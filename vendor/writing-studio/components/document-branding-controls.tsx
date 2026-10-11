"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { documentAppearance, type DocumentAppearance } from "@/vendor/writing-studio/lib/document-appearance";

export function DocumentBrandingControls({ value, onChange, picturesLocked = true, whitePage = false }: { value?: DocumentAppearance; onChange: (value: DocumentAppearance) => void; picturesLocked?: boolean; whitePage?: boolean }) {
  const appearance = documentAppearance(value), [uploading, setUploading] = useState(false);
  const latestAppearance = useRef(appearance);
  useLayoutEffect(() => { latestAppearance.current = appearance; }, [appearance]);
  async function uploadLogo(file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 3_000_000) { toast.error("Choose a PNG, JPG, or WebP logo smaller than 3 MB."); return; }
    setUploading(true);
    try {
      const image = await createImageBitmap(file);
      const scale = Math.min(1, 480 / image.width, 180 / image.height);
      const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d"); if (!context) throw new Error("LOGO_UNAVAILABLE");
      context.drawImage(image, 0, 0, canvas.width, canvas.height); image.close();
      const logoDataUrl = canvas.toDataURL("image/webp", 0.88);
      if (logoDataUrl.length > 180000) throw new Error("LOGO_TOO_LARGE");
      onChange({ ...latestAppearance.current, logoDataUrl });
    } catch { toast.error("The logo could not be opened. Try a smaller PNG, JPG, or WebP image."); }
    finally { setUploading(false); }
  }
  const rule = whitePage ? "border-[#E6EBF0]" : "border-[#252530]";
  const heading = whitePage ? "text-[#172A3E]" : "text-[#e7e7ef]";
  const hint = whitePage ? "text-[#778495]" : "text-[#8d8d9b]";
  const control = whitePage ? "border-[#D8E0E8] bg-white text-[#25374A]" : "border-[#252530] bg-navy-800 text-[#e7e7ef]";
  const swatch = whitePage ? "border-[#D8E0E8] text-[#46586A]" : "border-[#252530] text-[#8d8d9b]";
  const row = whitePage ? "text-[#46586A]" : "text-[#8d8d9b]";
  const track = whitePage ? "data-[state=unchecked]:bg-[#CBD5E1]" : "data-[state=unchecked]:bg-[#30303a]";
  return <section className={`border-b py-[18px] ${rule}`} aria-label="Document appearance"><h2 className={`mb-2 text-xs font-bold [text-shadow:none] ${heading}`}>Document appearance</h2><p className={`mb-3 text-[10px] leading-4 ${hint}`}>Your logo and colors update the preview immediately. Layout and typography follow the TraceGrid format.</p>
    <div className="flex items-center gap-2"><label className={`flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[5px] border px-3 text-xs ${control}`}><Upload className="size-3.5" />{uploading ? "Opening logo…" : appearance.logoDataUrl ? "Replace logo" : "Upload logo"}<input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload document logo" disabled={uploading} className="sr-only" onChange={event => { void uploadLogo(event.target.files?.[0]); event.target.value = ""; }} /></label>{appearance.logoDataUrl && <button type="button" aria-label="Remove document logo" onClick={() => onChange({ ...appearance, logoDataUrl: undefined })} className={`grid size-9 place-items-center rounded-[5px] border ${swatch}`}><X className="size-3.5" /></button>}</div>
    <div className="mt-3 grid grid-cols-2 gap-2">{([['primaryColor', 'Primary color'], ['accentColor', 'Accent color'], ['textColor', 'Text color'], ['paperColor', 'Paper color']] as const).map(([key, label]) => <label key={key} className={`flex items-center gap-2 rounded-[5px] border p-2 text-[10px] font-semibold ${swatch}`}><input type="color" aria-label={label} value={appearance[key]} onChange={event => onChange({ ...appearance, [key]: event.target.value })} className="size-6 shrink-0 cursor-pointer border-0 bg-transparent p-0" />{label}</label>)}</div>
    <div className="mt-4 space-y-3">{([['includeBullets', 'Include bullet points'], ['includeTables', 'Include tables'], ['includeGraphs', 'Include graphs or diagrams']] as const).map(([key, label]) => <label key={key} className={`flex items-center justify-between gap-3 text-[11px] ${row}`}>{label}<Switch aria-label={label} checked={appearance[key]} onCheckedChange={checked => onChange({ ...appearance, [key]: checked })} className={`data-[state=checked]:bg-[#5b21b6] ${track}`} /></label>)}</div>
    <label className={`mt-3 flex items-center justify-between gap-3 text-[11px] ${row}`}>Include pictures<Switch aria-label="Include pictures" checked={appearance.includePictures === true} disabled={picturesLocked} onCheckedChange={includePictures => onChange({ ...appearance, includePictures })} className={`data-[state=checked]:bg-[#5b21b6] ${track}`} /></label>
    <p className={`mt-2 text-[10px] leading-4 ${hint}`}>Choose pictures before generating a new document. Only suitable, context-specific illustrations are included. After generation, paste your own pictures into Report content or start a new document.</p>
    <p className={`mt-3 text-[10px] leading-4 ${hint}`}>Turning a presentation option off keeps its information as text.</p>
  </section>;
}
