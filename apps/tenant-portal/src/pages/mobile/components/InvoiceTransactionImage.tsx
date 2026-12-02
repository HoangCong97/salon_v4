import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Eye, ImageIcon, Loader2, Trash2, X } from "lucide-react";
import { api } from "../../../utils/apiClient";
import { queryKeys } from "../../../utils/queryKeys";
import { useToast } from "../../../components/desktop/ToastProvider";
import { Invoice } from "../../desktop/Invoices/types";

/** Thu nhỏ ảnh chụp (thường 3–12MB) về ≤1600px, JPEG — vẫn đọc rõ biên lai, dưới giới hạn 5MB của server */
function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const MAX = 1600;
      const scale = Math.min(1, MAX / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Không xử lý được ảnh"));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Không đọc được file ảnh"));
    };
    img.src = url;
  });
}

interface Props {
  invoice: Invoice;
}

/** Nút máy ảnh cạnh phương thức thanh toán: chụp/chọn ảnh giao dịch và gắn vào hóa đơn */
export default function InvoiceTransactionImage({ invoice }: Props) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);

  const [imageUrl, setImageUrl] = useState<string | null>(
    invoice.imageTransaction ?? null,
  );
  const [sheetOpen, setSheetOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setImageUrl(invoice.imageTransaction ?? null);
  }, [invoice.id, invoice.imageTransaction]);

  const saveImage = async (url: string | null) => {
    await api.put(
      `/tenants/${invoice.tenantId}/branches/${invoice.branchId}/invoices/${invoice.id}/transaction-image`,
      { imageUrl: url },
    );
    setImageUrl(url);
    queryClient.invalidateQueries({
      queryKey: queryKeys.invoices.all(invoice.tenantId, invoice.branchId),
    });
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // cho phép chọn lại cùng một ảnh
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Vui lòng chọn file ảnh");
      return;
    }
    setBusy(true);
    try {
      const base64 = await compressImage(file);
      const { url } = await api.post<{ url: string }>(
        `/tenants/${invoice.tenantId}/upload`,
        { file: base64, category: "transactions", filename: "giao-dich.jpg" },
      );
      await saveImage(url);
      toast.success("Đã lưu ảnh giao dịch");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi tải ảnh lên");
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setSheetOpen(false);
    if (!window.confirm("Gỡ ảnh giao dịch khỏi hóa đơn này?")) return;
    setBusy(true);
    try {
      await saveImage(null);
      toast.success("Đã gỡ ảnh giao dịch");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi gỡ ảnh");
    } finally {
      setBusy(false);
    }
  };

  const pick = (input: HTMLInputElement | null) => {
    setSheetOpen(false);
    input?.click();
  };

  const optionClass =
    "flex w-full items-center gap-3 min-h-[52px] px-4 border-0 bg-transparent font-[inherit] text-[16px] text-slate-800 text-left cursor-pointer active:bg-slate-100";

  return (
    <>
      <button
        type="button"
        onClick={() => !busy && setSheetOpen(true)}
        aria-label={imageUrl ? "Ảnh giao dịch" : "Thêm ảnh giao dịch"}
        className="-my-1.5 flex h-11 w-11 shrink-0 items-center justify-center border-0 bg-transparent p-0 font-[inherit] cursor-pointer"
      >
        <span
          className={`relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full ${
            imageUrl ? "ring-2 ring-blue-500" : "bg-slate-100 text-slate-500"
          }`}
        >
          {busy ? (
            <Loader2 size={16} className="animate-spin text-blue-600" />
          ) : imageUrl ? (
            <img src={imageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <Camera size={16} />
          )}
        </span>
      </button>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFile}
        className="hidden"
      />
      <input
        ref={libraryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        className="hidden"
      />

      {sheetOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[1100] flex items-end justify-center bg-slate-900/50"
            onClick={(e) => {
              e.stopPropagation();
              setSheetOpen(false);
            }}
          >
            <div
              className="w-full max-w-[500px] rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 pt-4 pb-2 text-[13px] font-semibold text-slate-500">
                Ảnh giao dịch
              </div>
              {imageUrl && (
                <button
                  type="button"
                  className={optionClass}
                  onClick={() => {
                    setSheetOpen(false);
                    setViewerOpen(true);
                  }}
                >
                  <Eye size={20} className="text-slate-500" />
                  Xem ảnh
                </button>
              )}
              <button
                type="button"
                className={optionClass}
                onClick={() => pick(cameraInputRef.current)}
              >
                <Camera size={20} className="text-slate-500" />
                {imageUrl ? "Chụp ảnh mới" : "Chụp ảnh"}
              </button>
              <button
                type="button"
                className={optionClass}
                onClick={() => pick(libraryInputRef.current)}
              >
                <ImageIcon size={20} className="text-slate-500" />
                Chọn từ thư viện
              </button>
              {imageUrl && (
                <button
                  type="button"
                  className={`${optionClass} !text-red-600`}
                  onClick={handleRemove}
                >
                  <Trash2 size={20} />
                  Gỡ ảnh
                </button>
              )}
              <div className="border-t border-slate-100 p-3">
                <button
                  type="button"
                  className="w-full min-h-[48px] rounded-xl border-0 bg-slate-100 font-[inherit] text-[16px] font-semibold text-slate-700 cursor-pointer"
                  onClick={() => setSheetOpen(false)}
                >
                  Hủy
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {viewerOpen &&
        imageUrl &&
        createPortal(
          <div
            className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/90"
            onClick={(e) => {
              e.stopPropagation();
              setViewerOpen(false);
            }}
          >
            <button
              type="button"
              aria-label="Đóng"
              className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full border-0 bg-white/15 text-white cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                setViewerOpen(false);
              }}
            >
              <X size={22} />
            </button>
            <img
              src={imageUrl}
              alt="Ảnh giao dịch"
              className="max-h-full max-w-full object-contain"
            />
          </div>,
          document.body,
        )}
    </>
  );
}
