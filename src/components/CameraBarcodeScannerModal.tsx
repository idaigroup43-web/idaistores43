import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Flashlight,
  ImagePlus,
  RefreshCw,
  ScanBarcode,
  SwitchCamera,
  X,
} from 'lucide-react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';

interface CameraBarcodeScannerModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}

type BarcodeDetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.13);
    setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 200);
  } catch {
    // Ignore audio context restriction errors
  }
}

export const CameraBarcodeScannerModal: React.FC<CameraBarcodeScannerModalProps> = ({
  open,
  title = 'Mobile Camera Barcode Scanner',
  subtitle = 'Point camera at product barcode or QR code to add item',
  onDetected,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastHitRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const mountedRef = useRef(false);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string>('Starting camera...');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [continuousMode, setContinuousMode] = useState<boolean>(false);
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [lastScannedCode, setLastScannedCode] = useState<string>('');
  const [manualCode, setManualCode] = useState<string>('');
  const [restartTick, setRestartTick] = useState<number>(0);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {
        // ignore
      }
      controlsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  const emitCode = useCallback(
    (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      const now = Date.now();
      if (lastHitRef.current.code === code && now - lastHitRef.current.at < 1500) {
        return;
      }
      lastHitRef.current = { code, at: now };
      setLastScannedCode(code);
      playScanBeep();
      try {
        navigator.vibrate?.(80);
      } catch {
        // ignore
      }
      onDetected(code);
      if (!continuousMode) {
        stopCamera();
        onClose();
      }
    },
    [continuousMode, onClose, onDetected, stopCamera]
  );

  const emitCodeRef = useRef(emitCode);
  useEffect(() => {
    emitCodeRef.current = emitCode;
  }, [emitCode]);

  useEffect(() => {
    mountedRef.current = open;
    if (!open) {
      stopCamera();
      setErrorMsg('');
      setLastScannedCode('');
      setManualCode('');
      return;
    }

    let cancelled = false;

    const startScanner = async () => {
      stopCamera();
      setErrorMsg('');
      setStatusMsg('Requesting camera permission...');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg(
          'Live camera API is unavailable in this browser/context. You can take a barcode photo or enter code manually below.'
        );
        setStatusMsg('');
        return;
      }

      try {
        const videoConstraints: MediaTrackConstraints = selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId } }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        if (cancelled || !mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        // Check torch capability & enumerate cameras after permission grant
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          try {
            const caps = videoTrack.getCapabilities?.() as MediaTrackCapabilities & {
              torch?: boolean;
            };
            setTorchSupported(Boolean(caps?.torch));
          } catch {
            setTorchSupported(false);
          }
        }

        try {
          const allDevs = await navigator.mediaDevices.enumerateDevices();
          const videoDevs = allDevs.filter((d) => d.kind === 'videoinput');
          if (!cancelled) setDevices(videoDevs);
        } catch {
          // ignore
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = stream;
        videoEl.setAttribute('playsinline', 'true');
        await videoEl.play().catch(() => undefined);

        setStatusMsg('Scanning... Align barcode inside frame');

        // Start ZXing continuous decoder on the active video stream
        const reader = new BrowserMultiFormatReader();
        try {
          const controls = await reader.decodeFromStream(stream, videoEl, (result) => {
            if (cancelled) return;
            if (result) {
              const text = result.getText();
              if (text) emitCodeRef.current(text);
            }
          });
          if (cancelled) {
            controls.stop();
          } else {
            controlsRef.current = controls;
          }
        } catch {
          // If ZXing decodeFromStream hits stream lock, try decodeFromVideoElement
          try {
            const controls = await reader.decodeFromVideoElement(videoEl, (result) => {
              if (cancelled) return;
              if (result) {
                const text = result.getText();
                if (text) emitCodeRef.current(text);
              }
            });
            if (cancelled) {
              controls.stop();
            } else {
              controlsRef.current = controls;
            }
          } catch {
            // Fallback below uses native BarcodeDetector if available
          }
        }

        // Also run native BarcodeDetector loop in parallel when supported for ultra-fast 1D mobile recognition
        const NativeDetector = (
          window as unknown as {
            BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
          }
        ).BarcodeDetector;
        if (NativeDetector) {
          try {
            const detector = new NativeDetector({
              formats: [
                'code_128',
                'ean_13',
                'ean_8',
                'upc_a',
                'upc_e',
                'code_39',
                'code_93',
                'itf',
                'codabar',
                'qr_code',
              ],
            });
            let busy = false;
            const tick = () => {
              if (cancelled || !mountedRef.current) return;
              if (!busy && videoEl.readyState >= 2) {
                busy = true;
                detector
                  .detect(videoEl)
                  .then((barcodes) => {
                    if (!cancelled && barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                      emitCodeRef.current(barcodes[0].rawValue);
                    }
                  })
                  .catch(() => undefined)
                  .finally(() => {
                    busy = false;
                  });
              }
              rafRef.current = requestAnimationFrame(tick);
            };
            rafRef.current = requestAnimationFrame(tick);
          } catch {
            // Ignore unsupported formats in native BarcodeDetector
          }
        }
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.name === 'NotAllowedError'
              ? 'Camera permission denied. Please allow camera access in browser settings or use Photo Capture below.'
              : err.name === 'NotFoundError'
                ? 'No camera found on this device. Use Photo Capture or Manual Entry below.'
                : err.message
            : 'Could not open camera.';
        setErrorMsg(msg);
        setStatusMsg('');
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, selectedDeviceId, restartTick, stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleCycleCamera = () => {
    if (devices.length < 2) {
      setRestartTick((t) => t + 1);
      return;
    }
    const idx = devices.findIndex((d) => d.deviceId === selectedDeviceId);
    const nextIdx = (idx + 1) % devices.length;
    setSelectedDeviceId(devices[nextIdx].deviceId);
  };

  const handlePhotoDecode = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      setStatusMsg('Reading barcode from photo...');
      setErrorMsg('');
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(url);
      if (result?.getText()) {
        emitCode(result.getText());
      } else {
        setErrorMsg('No barcode detected in photo. Try clearer lighting or enter manually.');
      }
    } catch {
      setErrorMsg('Could not read barcode from photo. Try holding closer or enter manually.');
    } finally {
      URL.revokeObjectURL(url);
      setStatusMsg('Align barcode inside frame');
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
              <ScanBarcode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">{title}</h3>
              <p className="text-[11px] text-slate-300 truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="relative bg-black aspect-[4/3] w-full overflow-hidden flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-cover"
          />

          {/* Targeting frame overlay */}
          {!errorMsg && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-4/5 max-w-[280px] h-32 rounded-xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)] relative">
                <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-0.5 bg-rose-500/90 animate-pulse" />
              </div>
            </div>
          )}

          {/* Top overlay controls */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
            {torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`p-2 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  torchOn
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-900/80 text-white hover:bg-slate-900'
                }`}
                title="Toggle Flash Light"
              >
                <Flashlight className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleCycleCamera}
              className="px-2.5 py-2 rounded-lg bg-slate-900/80 text-white hover:bg-slate-900 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              title="Switch Camera"
            >
              <SwitchCamera className="w-4 h-4" />
              <span>{devices.length > 1 ? 'Flip' : 'Retry'}</span>
            </button>
          </div>

          {errorMsg && (
            <div className="absolute inset-0 bg-slate-900/95 p-5 flex flex-col items-center justify-center text-center text-white space-y-3">
              <Camera className="w-9 h-9 text-amber-400" />
              <p className="text-xs text-slate-200 leading-relaxed">{errorMsg}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setRestartTick((t) => t + 1)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Capture Photo</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Controls & Status */}
        <div className="p-4 space-y-3 bg-white overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={continuousMode}
                onChange={(e) => setContinuousMode(e.target.checked)}
                className="w-3.5 h-3.5 accent-emerald-600 rounded"
              />
              <span>Multi-Scan Mode (Keep camera open)</span>
            </label>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Photo / Gallery</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoDecode}
              className="hidden"
            />
          </div>

          {statusMsg && !errorMsg && (
            <div className="text-[11px] text-slate-500 text-center">{statusMsg}</div>
          )}

          {lastScannedCode && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Scanned:</span>
                <span className="font-mono-num">{lastScannedCode}</span>
              </span>
            </div>
          )}

          {/* Manual Fallback */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) {
                emitCode(manualCode.trim());
                setManualCode('');
              }
            }}
            className="flex gap-2 pt-2 border-t border-slate-100"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Or type barcode manually..."
              className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Add
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
