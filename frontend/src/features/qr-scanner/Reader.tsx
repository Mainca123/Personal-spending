import { useEffect, useId, useRef, useState } from "react";
import { Camera, ImagePlus, ScanLine } from "lucide-react";
import { Button } from "../../components/ui";
import { parseVietQR, type VietQR } from "../../lib/vietqr";
export function Reader({
  onRead,
  auto,
}: {
  onRead: (q: VietQR) => void;
  auto: boolean;
}) {
  const [camera, setCamera] = useState(auto),
    [file, setFile] = useState<File | null>(null),
    [error, setError] = useState("");
  const host = useId().replace(/[^a-zA-Z0-9_-]/g, "") + "-reader";
  const upload = useRef<HTMLInputElement>(null);
  // Serialize stop/start when switching from a live camera to a file.
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    if (!camera && !file) return;
    let active = true;
    let scanner: import("html5-qrcode").Html5Qrcode | undefined;
    function decoded(text: string) {
      if (!active) return;
      const result = parseVietQR(text);
      if (result.isValid) {
        active = false;
        onRead(result);
      } else setError("Mã này không phải VietQR chuyển khoản hợp lệ.");
    }
    queue.current = queue.current
      .then(async () => {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } =
          await import("html5-qrcode");
        if (!active) return;
        scanner = new Html5Qrcode(host, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        if (file) decoded(await scanner.scanFile(file, false));
        else
          await scanner.start(
            { facingMode: "environment" },
            { fps: 8 },
            decoded,
            () => {},
          );
      })
      .catch(() => {
        if (active) {
          setError(
            file
              ? "Không đọc được mã trong ảnh. Hãy chọn ảnh rõ hơn."
              : "Không mở được camera. Hãy kiểm tra quyền camera hoặc chọn ảnh QR.",
          );
          setCamera(false);
        }
      });
    return () => {
      active = false;
      queue.current = queue.current
        .then(async () => {
          if (scanner?.isScanning) await scanner.stop();
          if (document.getElementById(host)) scanner?.clear();
        })
        .catch(() => {});
    };
  }, [camera, file, host, onRead]);
  return (
    <>
      <div className="scan-area">
        <div id={host} />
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
