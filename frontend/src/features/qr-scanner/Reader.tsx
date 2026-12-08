import { useEffect, useId, useRef, useState } from "react";
import { Camera, ImagePlus, ScanLine } from "lucide-react";
import { Button } from "../../components/ui";
import { parseVietQR, type VietQR } from "../../lib/vietqr";
export function Reader({ onRead }: { onRead: (q: VietQR) => void }) {
  const [camera, setCamera] = useState(true),
    [file, setFile] = useState<File | null>(null),
    [error, setError] = useState("");
  const host = useId().replace(/[^a-zA-Z0-9_-]/g, "") + "-reader";
  const upload = useRef<HTMLInputElement>(null);
  const fileSequence = useRef(0);
  const viewfinder = useRef<HTMLDivElement>(null);
  // A camera permission prompt can outlive the view that requested it.
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    if (!camera) return;
    let active = true;
    let scanner: import("html5-qrcode").Html5Qrcode | undefined;
    let started = false;
    const container = viewfinder.current!;
    const observer = new MutationObserver(() => {
      const video = container.querySelector("video");
      if (video) {
        video.playsInline = true;
        video.muted = true;
        video.autoplay = true;
        observer.disconnect();
      }
    });
    observer.observe(container, { childList: true, subtree: true });
    queue.current = queue.current
      .then(async () => {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } =
          await import("html5-qrcode");
        if (!active) return;
        scanner = new Html5Qrcode(host, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        await scanner.start(
          { facingMode: "environment" },
          { fps: 8 },
          (text) => {
            if (!active) return;
            const qr = parseVietQR(text);
            if (!qr.isValid) {
              setError("Mã này không phải VietQR chuyển khoản hợp lệ.");
              return;
            }
            active = false;
            setCamera(false);
            onRead(qr);
          },
          () => {},
        );
        started = true;
      })
      .catch((cause) => {
        if (active) {
          setError(
            /NotAllowed|Permission|SecurityError/i.test(String(cause))
              ? "Quyền camera bị chặn. Hãy cho phép truy cập camera trong cài đặt trang web rồi bật lại camera."
              : "Không mở được camera. Hãy kiểm tra camera, mở trang qua HTTPS hoặc chọn ảnh QR.",
          );
          setCamera(false);
        }
      });
    return () => {
      active = false;
      observer.disconnect();
      queue.current = queue.current
        .then(async () => {
          if (started) await scanner!.stop();
        })
        .catch(() => {});
    };
  }, [camera, host, onRead]);
  useEffect(() => {
    if (!file) return;
    let active = true;
    // Keep image decoding available even while a camera prompt is pending.
    const fileHost = document.createElement("div");
    fileHost.id = host + "-file-" + ++fileSequence.current;
    fileHost.hidden = true;
    document.body.append(fileHost);
    async function scan(image: File) {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (!active) return;
        const reader = new Html5Qrcode(fileHost.id);
        const qr = parseVietQR(await reader.scanFile(image, false));
        if (!active) return;
        if (qr.isValid) onRead(qr);
        else setError("Mã này không phải VietQR chuyển khoản hợp lệ.");
      } catch {
        if (active)
          setError("Không đọc được mã trong ảnh. Hãy chọn ảnh rõ hơn.");
      } finally {
        fileHost.remove();
      }
    }
    void scan(file);
    return () => {
      active = false;
    };
  }, [file, host, onRead]);
  return (
    <>
      <div className="scan-area">
        <div id={host} ref={viewfinder} />
        {!camera && <ScanLine size={88} strokeWidth={1} />}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="chips">
        <Button
          className="primary"
          onClick={() => {
            setFile(null);
            setError("");
            setCamera(!camera);
          }}
        >
          <Camera size={18} />
          {camera ? "Tắt camera" : "Bật camera sau"}
        </Button>
        <Button onClick={() => upload.current?.click()}>
          <ImagePlus size={18} /> Chọn ảnh QR
        </Button>
      </div>
      <p className="muted" style={{ fontSize: "0.82rem", margin: 0 }}>
        Mẹo iPhone để không bị hỏi quyền camera nhiều lần: bấm biểu tượng thanh
        địa chỉ Safari → <b>Cài đặt trang web</b> → <b>Camera</b> → chọn{" "}
        <b>Cho phép</b>.
      </p>
      <input
        ref={upload}
        hidden
        type="file"
        accept="image/*"
        onChange={(e) => {
          const next = e.target.files?.[0];
          if (next) {
            setCamera(false);
            setError("");
            setFile(next);
          }
          e.target.value = "";
        }}
      />
    </>
  );
}
