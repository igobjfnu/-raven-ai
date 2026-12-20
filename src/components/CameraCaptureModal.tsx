import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, SwitchCamera, X } from 'lucide-react';

interface CameraCaptureModalProps {
  isOpen: boolean;
  onCapture: (file: File) => void;
  onClose: () => void;
}

export function CameraCaptureModal({ isOpen, onCapture, onClose }: CameraCaptureModalProps) {
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('المتصفح الحالي لا يدعم فتح الكاميرا مباشرة. يمكنك استخدام خيار رفع الصور.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setIsReady(true);
    } catch {
      setCameraError('تعذر الوصول إلى الكاميرا. يرجى التأكد من منح صلاحية الكاميرا في المتصفح.');
    }
  }, [facingMode, stopCamera]);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCapturedUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setCapturedBlob(null);
      setCameraError(null);
      return;
    }

    if (!capturedUrl) {
      void startCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isOpen, capturedUrl, startCamera, stopCamera]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleTakeSnapshot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        setCapturedBlob(blob);
        setCapturedUrl(url);
        stopCamera();
      },
      'image/jpeg',
      0.92
    );
  };

  const handleRetake = () => {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    setCapturedUrl(null);
    setCapturedBlob(null);
  };

  const handleConfirm = () => {
    if (!capturedBlob) return;
    const file = new File([capturedBlob], `raven-camera-${Date.now()}.jpg`, {
      type: 'image/jpeg',
    });
    onCapture(file);
    onClose();
  };

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="raven-camera-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#080F1E] border border-[#1E3159] rounded-2xl overflow-hidden shadow-2xl"
      >
        <div className="px-5 py-3.5 border-b border-[#162442] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-blue-400" />
            <h2 id="raven-camera-title" className="font-display text-base font-bold text-white">
              التقاط صورة بالكاميرا
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الكاميرا"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#132242] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-[#04070F] border border-[#172544] flex items-center justify-center">
            {cameraError ? (
              <p className="px-6 text-center text-xs text-red-200 leading-relaxed">
                {cameraError}
              </p>
            ) : capturedUrl ? (
              <img
                src={capturedUrl}
                alt="الصورة الملتقطة"
                className="w-full h-full object-contain"
              />
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            {capturedUrl ? (
              <>
                <button
                  type="button"
                  onClick={handleRetake}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[#0E1832] hover:bg-[#16264B] border border-[#22396B] text-xs font-medium text-slate-200 inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>إعادة الالتقاط</span>
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Check className="w-4 h-4" />
                  <span>إرفاق الصورة</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                  }
                  disabled={Boolean(cameraError)}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0E1832] hover:bg-[#16264B] border border-[#22396B] disabled:opacity-50 text-xs font-medium text-slate-200 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <SwitchCamera className="w-4 h-4 text-blue-400" />
                  <span>تبديل الكاميرا</span>
                </button>
                <button
                  type="button"
                  onClick={handleTakeSnapshot}
                  disabled={!isReady || Boolean(cameraError)}
                  className="flex-1 min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span>التقاط</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
