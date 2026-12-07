import { Download } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { downloadUrl, previewUrl } from "@/lib/upload";
import { useLightbox } from "@/store/lightbox";

export function Lightbox() {
  const { image, close } = useLightbox();
  return (
    <Dialog open={!!image} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-[min(92vw,64rem)] gap-0 border-0 bg-black/95 p-2 text-white sm:rounded-xl [&>button]:text-white">
        <DialogTitle className="sr-only">{image?.name ?? "Image"}</DialogTitle>
        <DialogDescription className="sr-only">
          Full size image preview
        </DialogDescription>
        {image && (
          <>
            <img
              src={previewUrl(image.url, 1600)}
              alt={image.name}
              className="mx-auto max-h-[80vh] w-auto max-w-full rounded-lg object-contain"
            />
            <div className="flex items-center justify-between gap-3 px-2 pb-1 pt-3 text-sm">
              <span className="truncate text-white/80">{image.name}</span>
              <a
                href={downloadUrl(image)}
                download={image.name}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-white/10 px-3 py-1.5 font-medium transition-colors hover:bg-white/20"
              >
                <Download className="h-4 w-4" /> Download
              </a>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
