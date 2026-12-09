import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  AlertCircle,
  Check,
  CheckCircle,
  Copy,
  Film,
  GripVertical,
  ImagePlus,
  Star,
  Upload,
  X,
} from "lucide-react";
import AdminLayout from "@/components/admin/AdminLayout";
import { Switch } from "@/components/ui/switch";
import { useCategories } from "@/hooks/useCategories";
import { useMediaSlots } from "@/hooks/useMediaSlots";
import { servicePageForFolder, slotKeysForPage } from "@/lib/servicePages";
import { isVideoFileName } from "@/lib/media";

type FileStatus = "pending" | "uploading" | "done" | "error";
type FileKind = "image" | "video";

interface StagedFile {
  id: string;
  file: File;
  kind: FileKind;
  /** Object URL used for the thumbnail; images only. */
  previewUrl?: string;
  editedName: string;
  nameEdited: boolean;
  /** Category the file will be stored in; empty means unsorted. */
  folder: string;
  status: FileStatus;
  cdnUrl?: string;
  error?: string;
  copied?: boolean;
}

const UNSORTED = "";

const getExt = (filename: string) => {
  const parts = filename.split(".");
  return parts.length > 1 ? parts.pop()!.toLowerCase() : "jpg";
};

const suggestName = (file: File, category: string, index: number) => {
  const ext = getExt(file.name);
  const num = String(index + 1).padStart(2, "0");
  return `cbs-masonry-${category}-${num}.${ext}`;
};

const kindOf = (file: File): FileKind =>
  file.type.startsWith("video/") || isVideoFileName(file.name) ? "video" : "image";

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

interface FileChipProps {
  staged: StagedFile;
  selected: boolean;
  context: "tray" | "bucket";
  onSelect: (id: string) => void;
  onDragStart: (event: React.DragEvent, id: string) => void;
  onRemove: (id: string) => void;
  onUnassign: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onCopy: (id: string, url: string) => void;
}

const FileChip = memo(({
  staged,
  selected,
  context,
  onSelect,
  onDragStart,
  onRemove,
  onUnassign,
  onRename,
  onCopy,
}: FileChipProps) => {
  const pending = staged.status === "pending";

  return (
    <div
      onClick={(event) => {
        event.stopPropagation();
        onSelect(staged.id);
      }}
      className={`w-[126px] rounded-md border bg-background overflow-hidden transition-all ${
        selected ? "border-primary ring-2 ring-primary/25" : "border-border hover:border-primary/60"
      }`}
    >
      {/* Thumbnail doubles as the drag handle, so the name stays editable */}
      <div
        draggable={pending}
        onDragStart={(event) => onDragStart(event, staged.id)}
        title={pending ? "Drag into a category, or click then click a category" : staged.editedName}
        className={`relative h-[78px] bg-muted ${pending ? "cursor-grab active:cursor-grabbing" : ""}`}
      >
        {staged.kind === "image" && staged.previewUrl ? (
          <img
            src={staged.previewUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover pointer-events-none"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-muted-foreground">
            <Film className="w-5 h-5" />
            <span className="text-[9px] font-semibold uppercase tracking-wide">Video</span>
          </div>
        )}

        <span className="absolute top-1 left-1 px-1 rounded-sm bg-black/60 text-[8px] font-bold uppercase text-white">
          {staged.kind === "image" ? "IMG" : "VID"}
        </span>

        {pending ? (
          <button
            onClick={(event) => {
              event.stopPropagation();
              if (context === "bucket") onUnassign(staged.id);
              else onRemove(staged.id);
            }}
            title={context === "bucket" ? "Move back to unsorted" : "Remove this file"}
            className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/60 flex items-center justify-center hover:bg-destructive transition-colors"
          >
            <X className="w-2.5 h-2.5 text-white" />
          </button>
        ) : (
          <span className="absolute top-1 right-1">
            {staged.status === "uploading" && (
              <span className="block w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            )}
            {staged.status === "done" && <CheckCircle className="w-3.5 h-3.5 text-primary" />}
            {staged.status === "error" && <AlertCircle className="w-3.5 h-3.5 text-destructive" />}
          </span>
        )}
      </div>

      <input
        type="text"
        value={staged.editedName}
        onChange={(event) => onRename(staged.id, event.target.value)}
        onClick={(event) => event.stopPropagation()}
        disabled={!pending}
        title={staged.editedName}
        className="w-full text-[9px] font-mono px-1.5 py-1 bg-background text-foreground border-t border-border focus:outline-none focus:bg-muted/40 disabled:opacity-70"
      />

      <div className="px-1.5 pb-1 flex items-center justify-between gap-1">
        <span className="text-[9px] text-muted-foreground">{formatSize(staged.file.size)}</span>
        {staged.status === "done" && staged.cdnUrl && (
          <button
            onClick={(event) => {
              event.stopPropagation();
              onCopy(staged.id, staged.cdnUrl!);
            }}
            title="Copy CDN URL"
            className="text-muted-foreground hover:text-primary transition-colors"
          >
            {staged.copied ? <Check className="w-3 h-3 text-primary" /> : <Copy className="w-3 h-3" />}
          </button>
        )}
      </div>

      {staged.error && (
        <p className="px-1.5 pb-1 text-[9px] text-destructive leading-snug break-words">{staged.error}</p>
      )}
    </div>
  );
});

interface CategoryTargetProps {
  label: string;
  count: number;
  active: boolean;
  highlighted: boolean;
  isPage?: boolean;
  onOver: () => void;
  onLeave: () => void;
  onDrop: (event: React.DragEvent) => void;
  onClick: () => void;
}

/** One row in the left-hand category rail: a compact drop target. */
const CategoryTarget = ({
  label,
  count,
  active,
  highlighted,
  isPage,
  onOver,
  onLeave,
  onDrop,
  onClick,
}: CategoryTargetProps) => (
  <div
    onDragOver={(event) => {
      event.preventDefault();
      onOver();
    }}
    onDragLeave={onLeave}
    onDrop={onDrop}
    onClick={onClick}
    className={`flex items-center gap-2 px-2 py-1.5 rounded border cursor-pointer transition-all ${
      active
        ? "border-primary bg-primary/10 ring-2 ring-primary/20"
        : highlighted
        ? "border-border hover:border-primary/70 hover:bg-muted/60"
        : "border-transparent hover:border-border hover:bg-muted/50"
    }`}
  >
    <span className="flex-1 min-w-0 text-[11px] font-medium text-foreground truncate">{label}</span>
    {isPage && (
      <span className="text-[8px] font-bold uppercase px-1 rounded-sm bg-primary/10 text-primary flex-shrink-0">
        Page
      </span>
    )}
    <span
      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-sm flex-shrink-0 ${
        count ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
      }`}
    >
      {count}
    </span>
  </div>
);

const AdminUpload = () => {
  const { categories, loading: catLoading } = useCategories();
  const { slots, assignSlot, refetch: refetchSlots } = useMediaSlots();

  const [files, setFiles] = useState<StagedFile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [dropZoneActive, setDropZoneActive] = useState(false);
  const [featureHome, setFeatureHome] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [allCopied, setAllCopied] = useState(false);
  const [progress, setProgress] = useState<{ total: number; done: number; failed: number } | null>(null);
  const abortRef = useRef(false);
  const runningRef = useRef(false);
  const [lastUpload, setLastUpload] = useState<{
    total: number;
    photos: number;
    videos: number;
    folders: string[];
    placed: number;
    featured: boolean;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const folderLabel = (value: string) =>
    categories.find((category) => category.value === value)?.label ?? value;

  /** Service page categories first, since those feed the site's pages. */
  const orderedCategories = useMemo(
    () =>
      [...categories].sort((a, b) => {
        const aPage = Boolean(servicePageForFolder(a.value));
        const bPage = Boolean(servicePageForFolder(b.value));
        if (aPage === bPage) return 0;
        return aPage ? -1 : 1;
      }),
    [categories]
  );

  const pending = files.filter((f) => f.status === "pending");
  const pendingCount = pending.length;
  const unsortedCount = pending.filter((f) => !f.folder).length;
  const doneCount = files.filter((f) => f.status === "done").length;
  const canUpload = pendingCount > 0 && unsortedCount === 0 && !uploading;

  /** Adds files to the board, either unsorted or straight into a category. */
  const stageFiles = (incoming: File[], folder = UNSORTED) => {
    const usable = incoming.filter(
      (file) => file.type.startsWith("image/") || file.type.startsWith("video/") || isVideoFileName(file.name)
    );
    if (!usable.length) return;

    setFiles((prev) => {
      const alreadyInFolder = prev.filter((f) => f.folder === folder).length;
      const added = usable.map((file, index) => {
        const kind = kindOf(file);
        return {
          id: crypto.randomUUID(),
          file,
          kind,
          previewUrl: kind === "image" ? URL.createObjectURL(file) : undefined,
          editedName: suggestName(file, folder || "unsorted", alreadyInFolder + index),
          nameEdited: false,
          folder,
          status: "pending" as FileStatus,
        };
      });
      return [...prev, ...added];
    });
  };

  const handleDropZone = (event: React.DragEvent) => {
    event.preventDefault();
    setDropZoneActive(false);
    stageFiles(Array.from(event.dataTransfer.files));
  };

  const handleFileInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files) return;
    stageFiles(Array.from(event.target.files));
    event.target.value = "";
  };

  /** Puts a staged file into a category, or back into the unsorted tray. */
  const assignTo = useCallback((id: string, folder: string) => {
    setFiles((prev) => {
      const position = prev.filter((f) => f.id !== id && f.folder === folder).length;
      return prev.map((f) =>
        f.id === id && f.status === "pending"
          ? {
              ...f,
              folder,
              editedName: f.nameEdited
                ? f.editedName
                : suggestName(f.file, folder || "unsorted", position),
            }
          : f
      );
    });
    setSelectedId(null);
  }, []);

  const handleUnassign = useCallback((id: string) => assignTo(id, UNSORTED), [assignTo]);

  const handleChipSelect = useCallback(
    (id: string) => setSelectedId((current) => (current === id ? null : id)),
    []
  );

  /** Puts every unsorted file into one category at once. */
  const assignAllUnsorted = (folder: string) => {
    if (!folder) return;
    setFiles((prev) => {
      let position = prev.filter((f) => f.folder === folder).length;
      return prev.map((f) => {
        if (f.status !== "pending" || f.folder) return f;
        const index = position++;
        return {
          ...f,
          folder,
          editedName: f.nameEdited ? f.editedName : suggestName(f.file, folder, index),
        };
      });
    });
    setSelectedId(null);
  };

  const removeFile = useCallback((id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
    setSelectedId((current) => (current === id ? null : current));
  }, []);

  const renameFile = useCallback(
    (id: string, name: string) =>
      setFiles((prev) =>
        prev.map((f) => (f.id === id ? { ...f, editedName: name, nameEdited: true } : f))
      ),
    []
  );

  const handleChipDragStart = useCallback((event: React.DragEvent, id: string) => {
    event.dataTransfer.setData("text/plain", id);
    event.dataTransfer.effectAllowed = "move";
    setSelectedId(id);
  }, []);

  const handleBucketDrop = (event: React.DragEvent, folder: string) => {
    event.preventDefault();
    // Files dragged in from the computer land directly in this category.
    const dropped = Array.from(event.dataTransfer.files ?? []);
    if (dropped.length) {
      stageFiles(dropped, folder);
      setDragOverFolder(null);
      return;
    }
    const id = event.dataTransfer.getData("text/plain") || selectedId;
    if (id) assignTo(id, folder);
    setDragOverFolder(null);
  };

  const handleBucketClick = (folder: string) => {
    if (selectedId) assignTo(selectedId, folder);
  };

  const patchFile = (id: string, patch: Partial<StagedFile>) =>
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  /** How many files upload at the same time; large batches finish far sooner. */
  const UPLOAD_CONCURRENCY = 4;

  const runUpload = async (queue: StagedFile[]) => {
    if (!queue.length || runningRef.current) return;
    runningRef.current = true;
    abortRef.current = false;
    setUploading(true);
    setProgress({ total: queue.length, done: 0, failed: 0 });

    // Empty gallery spots, tracked per category so a mixed batch still fills pages correctly.
    const freeSlotsByFolder = new Map<string, string[]>();
    const succeeded: StagedFile[] = [];
    const foldersUsed = new Set<string>();
    let placed = 0;
    let nextIndex = 0;
    let completed = 0;

    const worker = async () => {
      for (;;) {
        if (abortRef.current) return;
        const index = nextIndex;
        nextIndex += 1;
        if (index >= queue.length) return;
        const staged = queue[index];

        patchFile(staged.id, { status: "uploading", error: undefined });

        try {
          const formData = new FormData();
          formData.append("file", staged.file);
          formData.append("fileName", staged.editedName);
          formData.append("folder", staged.folder);
          formData.append("featuredHome", String(featureHome && staged.kind === "image"));

          const { data, error } = await supabase.functions.invoke("bunny-upload", { body: formData });

          if (error || !data?.cdnUrl) {
            throw new Error(error?.message || data?.error || "Upload failed");
          }

          patchFile(staged.id, { status: "done", cdnUrl: data.cdnUrl, error: undefined });
          succeeded.push(staged);
          foldersUsed.add(staged.folder);

          if (staged.kind === "image") {
            const page = servicePageForFolder(staged.folder);
            if (page) {
              if (!freeSlotsByFolder.has(staged.folder)) {
                freeSlotsByFolder.set(
                  staged.folder,
                  slotKeysForPage(page).gallery.filter((key) => !slots[key])
                );
              }
              const slotKey = freeSlotsByFolder.get(staged.folder)!.shift();
              if (slotKey) {
                await assignSlot(slotKey, data.cdnUrl, page.slug);
                placed += 1;
              }
            }
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          patchFile(staged.id, { status: "error", error: message });
          completed += 1;
          setProgress((prev) => (prev ? { ...prev, done: completed, failed: prev.failed + 1 } : prev));
          continue;
        }

        completed += 1;
        setProgress((prev) => (prev ? { ...prev, done: completed } : prev));
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(UPLOAD_CONCURRENCY, queue.length) }, () => worker())
    );

    await refetchSlots();
    setLastUpload({
      total: succeeded.length,
      photos: succeeded.filter((f) => f.kind === "image").length,
      videos: succeeded.filter((f) => f.kind === "video").length,
      folders: [...foldersUsed].map(folderLabel),
      placed,
      featured: featureHome,
    });
    runningRef.current = false;
    setUploading(false);
    setProgress(null);
  };

  const uploadAll = async () => {
    if (!canUpload) return;
    await runUpload(pending);
  };

  const retryFailed = async () => {
    const failed = files.filter((f) => f.status === "error");
    if (!failed.length || uploading) return;
    setFiles((prev) =>
      prev.map((f) => (f.status === "error" ? { ...f, status: "pending", error: undefined } : f))
    );
    await runUpload(failed.map((f) => ({ ...f, status: "pending" as FileStatus, error: undefined })));
  };

  const copyUrl = useCallback(async (id: string, url: string) => {
    await navigator.clipboard.writeText(url);
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, copied: true } : f)));
    setTimeout(
      () => setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, copied: false } : f))),
      2000
    );
  }, []);

  const copyAllUrls = async () => {
    const urls = files.filter((f) => f.cdnUrl).map((f) => f.cdnUrl).join("\n");
    await navigator.clipboard.writeText(urls);
    setAllCopied(true);
    setTimeout(() => setAllCopied(false), 2000);
  };

  const unsortedFiles = pending.filter((f) => !f.folder);
  const failedCount = files.filter((f) => f.status === "error").length;

  useEffect(() => {
    if (!uploading) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);

  return (
    <AdminLayout>
      <div className="mx-auto max-w-[1100px] px-6 py-8 space-y-6">
        {/* Header + actions */}
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <div>
            <h1 className="text-base font-bold text-foreground">Upload photos &amp; videos</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Drop a batch in, then drag each file into a category. Files go to Bunny.net under
              that category.
            </p>
          </div>
          <div className="flex-1" />
          <div className="flex gap-2">
            {doneCount > 0 && (
              <button
                onClick={copyAllUrls}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-border rounded bg-background hover:bg-muted transition-colors"
              >
                {allCopied ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5" />}
                Copy All URLs
              </button>
            )}
            {pendingCount > 0 && (
              <button
                onClick={uploadAll}
                disabled={!canUpload}
                title={unsortedCount ? "Sort every file into a category first" : undefined}
                className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold uppercase tracking-wide bg-primary text-primary-foreground rounded-sm hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {uploading ? (
                  <div className="w-3.5 h-3.5 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {unsortedCount > 0
                  ? `Sort ${unsortedCount} file${unsortedCount !== 1 ? "s" : ""} first`
                  : `Upload ${pendingCount} file${pendingCount !== 1 ? "s" : ""}`}
              </button>
            )}
          </div>
        </div>

        {/* Upload progress */}
        {uploading && progress && (
          <div className="rounded border border-primary/30 bg-primary/5 px-4 py-3">
            <div className="flex items-center justify-between gap-3 mb-2">
              <span className="text-xs font-semibold text-foreground">
                Uploading {progress.done} of {progress.total}…
              </span>
              <div className="flex items-center gap-3">
                {progress.failed > 0 && (
                  <span className="text-[11px] text-destructive">{progress.failed} failed</span>
                )}
                <button
                  onClick={() => {
                    abortRef.current = true;
                  }}
                  className="text-[11px] text-muted-foreground hover:text-foreground underline"
                >
                  Stop
                </button>
              </div>
            </div>
            <div className="h-1.5 rounded bg-background border border-border overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{
                  width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                }}
              />
            </div>
            <p className="text-[10px] text-muted-foreground mt-2">
              Keep this tab open until it finishes — files already uploaded are saved, and failed
              ones can be retried.
            </p>
          </div>
        )}

        {/* Home page gallery option */}
        <div className="flex items-start gap-3 rounded border border-border bg-card px-4 py-3">
          <Star className={`w-4 h-4 flex-shrink-0 mt-0.5 ${featureHome ? "text-primary" : "text-muted-foreground"}`} />
          <div className="flex-1 min-w-0">
            <label htmlFor="feature-home" className="block text-sm font-medium text-foreground cursor-pointer">
              Also show these photos in the home page gallery
            </label>
            <p className="text-xs text-muted-foreground mt-0.5">
              Applies to every photo in the batch. Videos are stored in the library and are not
              added to the galleries.
            </p>
          </div>
          <Switch
            id="feature-home"
            checked={featureHome}
            onCheckedChange={setFeatureHome}
            className="mt-0.5 flex-shrink-0"
          />
        </div>

        {/* Result of the last upload */}
        {lastUpload && lastUpload.total > 0 && !uploading && (
          <div className="rounded border border-primary/30 bg-primary/5 px-4 py-3 flex items-start gap-2.5">
            <CheckCircle className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
            <p className="text-xs text-foreground leading-relaxed">
              {lastUpload.total} file{lastUpload.total !== 1 ? "s" : ""} uploaded
              {lastUpload.folders.length ? ` to ${lastUpload.folders.join(", ")}` : ""}
              {lastUpload.videos > 0
                ? ` — ${lastUpload.photos} photo${lastUpload.photos === 1 ? "" : "s"} and ${lastUpload.videos} video${
                    lastUpload.videos === 1 ? "" : "s"
                  }.`
                : "."}
              {lastUpload.placed > 0
                ? ` ${lastUpload.placed} photo${lastUpload.placed === 1 ? "" : "s"} filled empty gallery spots.`
                : ""}
              {lastUpload.photos - lastUpload.placed > 0
                ? ` ${lastUpload.photos - lastUpload.placed} stayed in the library — place them from the Media Library.`
                : ""}
              {lastUpload.videos > 0
                ? " Videos live in the library only; the page galleries show photos."
                : ""}
              {lastUpload.featured && lastUpload.photos > 0
                ? " The photos are also in the home page gallery."
                : ""}
            </p>
          </div>
        )}

        {/* Failed files can be retried without re-adding them */}
        {!uploading && failedCount > 0 && (
          <div className="rounded border border-destructive/30 bg-destructive/5 px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs text-foreground">
              {failedCount} file{failedCount === 1 ? "" : "s"} failed to upload. They are still
              staged below{files.length > 0 ? " with their error" : ""}.
            </span>
            <button
              onClick={retryFailed}
              className="px-3 py-1.5 rounded text-[11px] font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors whitespace-nowrap"
            >
              Retry failed
            </button>
          </div>
        )}

        {/* Drop zone */}
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDropZoneActive(true);
          }}
          onDragLeave={() => setDropZoneActive(false)}
          onDrop={handleDropZone}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-lg flex flex-col items-center justify-center py-10 cursor-pointer transition-all ${
            dropZoneActive
              ? "border-primary bg-primary/5"
              : "border-border bg-background hover:border-primary/50"
          }`}
        >
          <ImagePlus
            className={`w-9 h-9 mb-3 transition-colors ${
              dropZoneActive ? "text-primary" : "text-muted-foreground"
            }`}
          />
          <p className="text-sm font-medium text-foreground mb-1">
            {dropZoneActive ? "Drop files here" : "Drag & drop photos and videos, or click to browse"}
          </p>
          <p className="text-xs text-muted-foreground">
            JPG, PNG, WebP, MP4, WebM, MOV — multiple files supported
          </p>
          <p className="text-[11px] text-muted-foreground/70 mt-1">
            Staged files live in this tab until they upload — refreshing or closing it clears them.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            className="hidden"
            onChange={handleFileInput}
          />
        </div>

        {/* Sorting board: categories on the left, files on the right */}
        {files.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-[236px_1fr] gap-4 items-start">
            {/* Left: every category, always within reach */}
            <div className="rounded-lg border border-border bg-background overflow-hidden lg:sticky lg:top-20">
              <div className="px-3 py-2 border-b border-border bg-card/60 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Categories
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {pendingCount} to sort
                </span>
              </div>

              {catLoading ? (
                <div className="flex items-center justify-center h-16">
                  <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (
                <div className="p-1.5 space-y-1 max-h-[56vh] overflow-y-auto">
                  <CategoryTarget
                    label="Unsorted"
                    count={unsortedCount}
                    active={dragOverFolder === UNSORTED}
                    highlighted={Boolean(selectedId)}
                    onOver={() => setDragOverFolder(UNSORTED)}
                    onLeave={() => setDragOverFolder(null)}
                    onDrop={(event) => handleBucketDrop(event, UNSORTED)}
                    onClick={() => handleBucketClick(UNSORTED)}
                  />
                  <div className="h-px bg-border my-1" />
                  {orderedCategories.map((category) => (
                    <CategoryTarget
                      key={category.value}
                      label={category.label}
                      count={files.filter((f) => f.folder === category.value).length}
                      active={dragOverFolder === category.value}
                      highlighted={Boolean(selectedId)}
                      isPage={Boolean(servicePageForFolder(category.value))}
                      onOver={() => setDragOverFolder(category.value)}
                      onLeave={() => setDragOverFolder(null)}
                      onDrop={(event) => handleBucketDrop(event, category.value)}
                      onClick={() => handleBucketClick(category.value)}
                    />
                  ))}
                </div>
              )}

              <p className="px-3 py-2 text-[10px] text-muted-foreground border-t border-border leading-snug">
                {selectedId
                  ? "Now click the category you want."
                  : "Drag a file onto a category here, or click a file first."}
              </p>
            </div>

            {/* Right: the files themselves */}
            <div className="space-y-4 min-w-0">
              {/* Unsorted tray — drop here to take a file back out of a category */}
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragOverFolder(UNSORTED);
                }}
                onDragLeave={() => setDragOverFolder(null)}
                onDrop={(event) => handleBucketDrop(event, UNSORTED)}
                className={`rounded-lg border-2 border-dashed p-3 transition-colors ${
                  dragOverFolder === UNSORTED ? "border-primary bg-primary/5" : "border-border bg-card/40"
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Unsorted <span className={unsortedCount ? "text-primary" : ""}>({unsortedCount})</span>
                  </span>
                  {unsortedCount > 0 ? (
                    <select
                      value=""
                      onChange={(event) => assignAllUnsorted(event.target.value)}
                      disabled={uploading}
                      title="Put every unsorted file into one category at once"
                      className="text-[10px] border border-border rounded bg-background text-foreground px-1.5 py-1 max-w-[190px]"
                    >
                      <option value="">Move all {unsortedCount} to…</option>
                      {orderedCategories.map((category) => (
                        <option key={category.value} value={category.value}>
                          {category.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[10px] text-muted-foreground">
                      {selectedId ? "Now click a category on the left" : "Drag a file to the left, or click it first"}
                    </span>
                  )}
                </div>

                {unsortedFiles.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground/80 py-3 text-center">
                    {pendingCount === 0
                      ? "Nothing waiting — add more files above."
                      : "Every file has a category."}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {unsortedFiles.map((staged) => (
                      <FileChip
                        key={staged.id}
                        staged={staged}
                        selected={selectedId === staged.id}
                        context="tray"
                        onSelect={handleChipSelect}
                        onDragStart={handleChipDragStart}
                        onRemove={removeFile}
                        onUnassign={handleUnassign}
                        onRename={renameFile}
                        onCopy={copyUrl}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Files already sorted, grouped under their category */}
              {orderedCategories.map((category) => {
                const inCategory = files.filter((f) => f.folder === category.value);
                if (!inCategory.length) return null;

                return (
                  <div
                    key={category.value}
                    onDragOver={(event) => {
                      event.preventDefault();
                      setDragOverFolder(category.value);
                    }}
                    onDragLeave={() => setDragOverFolder(null)}
                    onDrop={(event) => handleBucketDrop(event, category.value)}
                    className={`rounded-lg border p-2.5 transition-all ${
                      dragOverFolder === category.value
                        ? "border-primary ring-2 ring-primary/20 bg-primary/5"
                        : "border-border"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-semibold text-foreground truncate">
                        {category.label}
                      </span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-sm bg-primary/10 text-primary">
                        {inCategory.length}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {inCategory.map((staged) => (
                        <FileChip
                          key={staged.id}
                          staged={staged}
                          selected={selectedId === staged.id}
                          context="bucket"
                          onSelect={handleChipSelect}
                          onDragStart={handleChipDragStart}
                          onRemove={removeFile}
                          onUnassign={handleUnassign}
                          onRename={renameFile}
                          onCopy={copyUrl}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}

              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <GripVertical className="w-3.5 h-3.5" />
                Drag by a thumbnail onto a category on the left — or click a file, then click the
                category. The name under each thumbnail becomes the file name in Bunny.net.
              </p>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminUpload;
