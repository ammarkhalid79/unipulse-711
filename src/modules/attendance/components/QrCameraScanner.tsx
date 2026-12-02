import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, type CameraDevice } from 'html5-qrcode';
import { Camera, CameraOff, ImageUp, RefreshCw } from 'lucide-react';
import { Button, Select } from '../../../shared/ui';

interface QrCameraScannerProps {
  disabled?: boolean;
  onScanDecoded: (decodedText: string) => Promise<void> | void;
}

const SCAN_COOLDOWN_MS = 2500;

export function QrCameraScanner({ disabled = false, onScanDecoded }: QrCameraScannerProps) {
  const readerId = useId().replace(/:/g, '_');
  const containerElementId = `qr_reader_${readerId}`;

  const qrInstanceRef = useRef<Html5Qrcode | null>(null);
  const lastDecodedRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });
  const processingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onScanDecodedRef = useRef(onScanDecoded);
  onScanDecodedRef.current = onScanDecoded;

  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [scanningFile, setScanningFile] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopScanner = useCallback(async () => {
    const instance = qrInstanceRef.current;
    if (!instance) {
      setCameraActive(false);
      return;
    }
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // Safe teardown
    } finally {
      qrInstanceRef.current = null;
      setCameraActive(false);
    }
  }, []);

  const loadCameras = useCallback(async () => {
    setCameraError(null);
    try {
      const devices = await Html5Qrcode.getCameras();
      setCameras(devices);
      if (devices.length > 0) {
        const rearCamera = devices.find((d) =>
          /back|rear|environment/i.test(d.label)
        );
        setSelectedCameraId((prev) => prev || rearCamera?.id || devices[0].id);
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to enumerate device cameras. Check browser permissions.';
      setCameraError(message);
    }
  }, []);

  useEffect(() => {
    void loadCameras();
    return () => {
      void stopScanner();
    };
  }, [loadCameras, stopScanner]);

  useEffect(() => {
    if (disabled && cameraActive) {
      void stopScanner();
    }
  }, [disabled, cameraActive, stopScanner]);

  const handleStartCamera = async () => {
    if (disabled || cameraActive) return;
    setCameraError(null);
    setStartingCamera(true);

    try {
      await stopScanner();
      const instance = new Html5Qrcode(containerElementId, { verbose: false });
      qrInstanceRef.current = instance;

      const cameraConfig: string | MediaTrackConstraints = selectedCameraId
        ? selectedCameraId
        : { facingMode: 'environment' };

      await instance.start(
        cameraConfig,
        {
          fps: 10,
          qrbox: { width: 220, height: 220 },
          aspectRatio: 1.333,
        },
        (decodedText) => {
          const now = Date.now();
          if (
            processingRef.current ||
            (decodedText === lastDecodedRef.current.text &&
              now - lastDecodedRef.current.time < SCAN_COOLDOWN_MS)
          ) {
            return;
          }
          lastDecodedRef.current = { text: decodedText, time: now };
          processingRef.current = true;
          Promise.resolve(onScanDecodedRef.current(decodedText)).finally(() => {
            processingRef.current = false;
          });
        },
        () => {
          // Ignore per-frame no-QR decode noise
        }
      );

      setCameraActive(true);
      if (cameras.length === 0) {
        void loadCameras();
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (/permission|notallowed|denied/i.test(raw)) {
        setCameraError(
          'Camera permission was denied. Allow camera access in your browser, or use Ticket Image Scan / Manual Token below.'
        );
      } else if (/notfound|requested device not found/i.test(raw)) {
        setCameraError(
          'No physical camera was detected on this device. Use Ticket Image Scan or Manual Check-In.'
        );
      } else {
        setCameraError(raw || 'Could not start QR camera scanner.');
      }
      await stopScanner();
    } finally {
      setStartingCamera(false);
    }
  };

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled) return;

    setCameraError(null);
    setScanningFile(true);
    try {
      if (cameraActive) {
        await stopScanner();
      }
      const fileScanner = new Html5Qrcode(containerElementId, { verbose: false });
      const decodedText = await fileScanner.scanFile(file, false);
      fileScanner.clear();
      await onScanDecodedRef.current(decodedText);
    } catch {
      setCameraError(
        'Could not detect a valid QR code in that image. Ensure the ticket QR code is clearly visible.'
      );
    } finally {
      setScanningFile(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-slate-950 overflow-hidden">
        <div
          id={containerElementId}
          className="w-full min-h-[240px] flex items-center justify-center text-slate-400"
        />
        {!cameraActive && (
          <div className="px-4 py-3 bg-slate-900 text-slate-200 text-xs flex items-center justify-between gap-2 border-t border-slate-800">
            <span>Camera viewfinder is idle</span>
            <span className="font-mono text-slate-400">
              {cameras.length > 0 ? `${cameras.length} camera(s) ready` : 'Ready'}
            </span>
          </div>
        )}
      </div>

      {cameraError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          {cameraError}
        </div>
      )}

      {cameras.length > 1 && (
        <Select
          label="Select Device Camera"
          value={selectedCameraId}
          disabled={cameraActive || disabled}
          onChange={(e) => setSelectedCameraId(e.target.value)}
          options={cameras.map((cam, idx) => ({
            value: cam.id,
            label: cam.label || `Camera ${idx + 1}`,
          }))}
        />
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        {!cameraActive ? (
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={disabled || startingCamera}
            isLoading={startingCamera}
            leftIcon={<Camera className="h-4 w-4" />}
            onClick={() => void handleStartCamera()}
          >
            Start Camera Scanner
          </Button>
        ) : (
          <Button
            type="button"
            variant="danger"
            size="sm"
            leftIcon={<CameraOff className="h-4 w-4" />}
            onClick={() => void stopScanner()}
          >
            Stop Camera
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || scanningFile}
          isLoading={scanningFile}
          leftIcon={<ImageUp className="h-4 w-4" />}
          onClick={() => fileInputRef.current?.click()}
        >
          Scan Ticket Image
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={cameraActive || disabled}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={() => void loadCameras()}
        >
          Refresh Cameras
        </Button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => void handleScanImageFile(e)}
          className="sr-only"
        />
      </div>
    </div>
  );
}
