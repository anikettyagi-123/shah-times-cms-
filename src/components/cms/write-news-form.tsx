
"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ImagePlus,
  Save,
  Send,
  Newspaper,
  X,
  CheckCircle2,
  AlertCircle,
  Search,
  Tags,
  Crop,
  ZoomIn,
  Globe,
  Eye,
  Bold,
  Underline,
  Italic,
  List,
  ListOrdered,
  Image as ImageIcon,
  ArrowLeft,
  Link2,
  Quote,
  Columns2,
  Video,
  Heading2,
  Heading3,
  Palette,
} from "lucide-react";

type CmsUser = {
  uid: string;
  email: string;
  name: string;
  role: "admin" | "verifier" | "reporter";
  reporterDesignation?: string;
  reporterBio?: string;
};

type Option = {
  id: string;
  name: string;
};

type NewsAction = "draft" | "submit";

type CustomCropRect = { x: number; y: number; width: number; height: number };
type CustomCropInteraction = {
  pointerId: number;
  mode: "draw" | "move" | "resize";
  handle: string;
  startClientX: number;
  startClientY: number;
  startRect: CustomCropRect;
};

type ExistingNews = {
  id: string;
  title: string;
  slug: string;
  category: string;
  categoryId: string;
  summary: string;
  titleHtml?: string;
  summaryHtml?: string;
  content: string;
  contentHtml?: string;
  tags: string[];
  tagIds: string[];
  imageUrl: string;
  location?: string;
  seo?: {
    title?: string;
    metaDescription?: string;
    focusKeyword?: string;
    ogTitle?: string;
    ogDescription?: string;
  };
  reporterProfile?: { name?: string; designation?: string; bio?: string } | null;
};

function escapeEditorHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function contentAsHtml(item?: ExistingNews | null) {
  if (!item) return "";
  if (item.contentHtml) return item.contentHtml;
  return item.content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeEditorHtml(line)}</p>`)
    .join("");
}

function richFieldAsHtml(html?: string, plainText = "") {
  if (html?.trim()) return html;
  return plainText ? `<p>${escapeEditorHtml(plainText)}</p>` : "";
}

function htmlToPlainText(html: string) {
  const container = document.createElement("div");
  container.innerHTML = html;
  return (container.innerText || container.textContent || "")
    .replace(/\u00a0/g, " ")
    .trim();
}

const MAX_IMAGE_SIZE = 4 * 1024 * 1024;

const NEWS_FORM_DRAFT_DB = "shah-times-cms-local";
const NEWS_FORM_DRAFT_STORE = "write-news-drafts";

function openNewsDraftDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("Browser storage is unavailable."));
      return;
    }

    const request = indexedDB.open(NEWS_FORM_DRAFT_DB, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(NEWS_FORM_DRAFT_STORE)) {
        database.createObjectStore(NEWS_FORM_DRAFT_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Unable to open local draft storage."));
  });
}

async function saveNewsFormDraft(key: string, value: unknown): Promise<void> {
  const database = await openNewsDraftDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(NEWS_FORM_DRAFT_STORE, "readwrite");
      transaction.objectStore(NEWS_FORM_DRAFT_STORE).put(value, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to save the temporary news form."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Temporary news form save was interrupted."));
    });
  } finally {
    database.close();
  }
}

async function readNewsFormDraft<T>(key: string): Promise<T | undefined> {
  const database = await openNewsDraftDatabase();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const transaction = database.transaction(NEWS_FORM_DRAFT_STORE, "readonly");
      const request = transaction.objectStore(NEWS_FORM_DRAFT_STORE).get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error ?? new Error("Unable to restore the temporary news form."));
    });
  } finally {
    database.close();
  }
}

async function deleteNewsFormDraft(key: string): Promise<void> {
  try {
    const database = await openNewsDraftDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(NEWS_FORM_DRAFT_STORE, "readwrite");
        transaction.objectStore(NEWS_FORM_DRAFT_STORE).delete(key);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error("Unable to clear the temporary news form."));
      });
    } finally {
      database.close();
    }
  } catch (error) {
    console.error("Unable to clear the local news form draft:", error);
  }
}

type PersistedNewsFormDraft = {
  title: string;
  titleHtml: string;
  slug: string;
  slugEdited: boolean;
  categoryId: string;
  categoryName: string;
  summary: string;
  summaryHtml: string;
  content: string;
  contentHtml: string;
  selectedReporter: string;
  location: string;
  existingImageUrl: string;
  seoTitle: string;
  metaDescription: string;
  focusKeyword: string;
  ogTitle: string;
  ogDescription: string;
  selectedTags: string[];
  tagSearch: string;
  image: File | null;
  croppedImage: File | null;
  inlineImageForCrop: File | null;
  cropOpen: boolean;
  cropZoom: number;
  cropPan: { x: number; y: number };
  cropAspectRatio: number;
  cropMode: "preset" | "custom";
  customCropRect: CustomCropRect;
  cropSourceSize: { width: number; height: number } | null;
  cropTarget: "featured" | "inline";
};

function makeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

export default function WriteNewsForm({
  user,
  existingNews,
  onCancel,
  onSaved,
}: {
  user: CmsUser;
  existingNews?: ExistingNews | null;
  onCancel?: () => void;
  onSaved?: () => void;
}) {
  const [title, setTitle] = useState(existingNews?.title ?? "");
  const [titleHtml, setTitleHtml] = useState(
    richFieldAsHtml(existingNews?.titleHtml, existingNews?.title ?? "")
  );
  const [slug, setSlug] = useState(existingNews?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(existingNews));
  const [categoryId, setCategoryId] = useState(existingNews?.categoryId ?? "");
  const [categoryName, setCategoryName] = useState(existingNews?.category ?? "");
  const [summary, setSummary] = useState(existingNews?.summary ?? "");
  const [summaryHtml, setSummaryHtml] = useState(
    richFieldAsHtml(existingNews?.summaryHtml, existingNews?.summary ?? "")
  );
  const [content, setContent] = useState(existingNews?.content ?? "");
  const [contentHtml, setContentHtml] = useState(contentAsHtml(existingNews));
  const reporterOptions = ["Wasi Siddiqui", "Asif Khan", "Shah Times Reporter"];
  const [selectedReporter, setSelectedReporter] = useState(
    existingNews?.reporterProfile?.name ?? ""
  );
  const [location, setLocation] = useState(existingNews?.location ?? "");
  const [existingImageUrl, setExistingImageUrl] = useState(existingNews?.imageUrl ?? "");

  const [seoTitle, setSeoTitle] = useState(existingNews?.seo?.title ?? "");
  const [metaDescription, setMetaDescription] = useState(existingNews?.seo?.metaDescription ?? "");
  const [focusKeyword, setFocusKeyword] = useState(existingNews?.seo?.focusKeyword ?? "");
  const [ogTitle, setOgTitle] = useState(existingNews?.seo?.ogTitle ?? "");
  const [ogDescription, setOgDescription] = useState(existingNews?.seo?.ogDescription ?? "");

  const [categories, setCategories] = useState<Option[]>([]);
  const [availableTags, setAvailableTags] = useState<Option[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>(existingNews?.tagIds ?? []);
  const [tagSearch, setTagSearch] = useState("");

  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [cropOpen, setCropOpen] = useState(false);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropPan, setCropPan] = useState({ x: 0, y: 0 });
  const [cropAspectRatio, setCropAspectRatio] = useState(16 / 9);
  const [cropMode, setCropMode] = useState<"preset" | "custom">("preset");
  const [customCropRect, setCustomCropRect] = useState<CustomCropRect>({
    x: 0.1, y: 0.1, width: 0.8, height: 0.8,
  });
  const [cropSourceSize, setCropSourceSize] = useState<{ width: number; height: number } | null>(null);
  const [cropTarget, setCropTarget] = useState<"featured" | "inline">("featured");
  const [inlineImageForCrop, setInlineImageForCrop] = useState<File | null>(null);
  const [inlineImageForCropPreview, setInlineImageForCropPreview] = useState("");
  const [croppedImage, setCroppedImage] = useState<File | null>(null);
  const [croppedImagePreview, setCroppedImagePreview] = useState("");
  const [cropLoading, setCropLoading] = useState(false);

  const [loading, setLoading] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const inlineImageInputRef = useRef<HTMLInputElement>(null);
  const titleEditorRef = useRef<HTMLDivElement>(null);
  const summaryEditorRef = useRef<HTMLDivElement>(null);
  const contentEditorRef = useRef<HTMLDivElement>(null);
  const cropDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const customCropInteractionRef = useRef<CustomCropInteraction | null>(null);
  const draftStorageKey = `write-news-form:${user.uid}`;
  const draftHydratedRef = useRef(Boolean(existingNews?.id));
  const skipNextDraftSaveRef = useRef(false);
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Restore an unfinished new-article form from this browser. File objects are
  // stored in IndexedDB so both the original and cropped images survive reloads.
  useEffect(() => {
    let active = true;

    async function restoreDraft() {
      if (existingNews?.id) {
        draftHydratedRef.current = true;
        return;
      }

      try {
        const draft = await readNewsFormDraft<PersistedNewsFormDraft>(draftStorageKey);
        if (!active) return;

        if (draft) {
          setTitle(draft.title ?? "");
          setTitleHtml(draft.titleHtml ?? "");
          setSlug(draft.slug ?? "");
          setSlugEdited(Boolean(draft.slugEdited));
          setCategoryId(draft.categoryId ?? "");
          setCategoryName(draft.categoryName ?? "");
          setSummary(draft.summary ?? "");
          setSummaryHtml(draft.summaryHtml ?? "");
          setContent(draft.content ?? "");
          setContentHtml(draft.contentHtml ?? "");
          setSelectedReporter(draft.selectedReporter ?? "");
          setLocation(draft.location ?? "");
          setExistingImageUrl(draft.existingImageUrl ?? "");
          setSeoTitle(draft.seoTitle ?? "");
          setMetaDescription(draft.metaDescription ?? "");
          setFocusKeyword(draft.focusKeyword ?? "");
          setOgTitle(draft.ogTitle ?? "");
          setOgDescription(draft.ogDescription ?? "");
          setSelectedTags(draft.selectedTags ?? []);
          setTagSearch(draft.tagSearch ?? "");
          setImage(draft.image ?? null);
          setCroppedImage(draft.croppedImage ?? null);
          setInlineImageForCrop(draft.inlineImageForCrop ?? null);
          setImagePreview(draft.image ? URL.createObjectURL(draft.image) : "");
          setCroppedImagePreview(draft.croppedImage ? URL.createObjectURL(draft.croppedImage) : "");
          setInlineImageForCropPreview(draft.inlineImageForCrop ? URL.createObjectURL(draft.inlineImageForCrop) : "");
          setCropOpen(Boolean(draft.cropOpen));
          setCropZoom(draft.cropZoom ?? 1);
          setCropPan(draft.cropPan ?? { x: 0, y: 0 });
          setCropAspectRatio(draft.cropAspectRatio ?? 16 / 9);
          setCropMode(draft.cropMode ?? "preset");
          setCustomCropRect(draft.customCropRect ?? { x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
          setCropSourceSize(draft.cropSourceSize ?? null);
          setCropTarget(draft.cropTarget ?? "featured");

          // Rehydrate the DOM-managed rich text editors without changing their HTML.
          requestAnimationFrame(() => {
            if (!active) return;
            if (titleEditorRef.current) titleEditorRef.current.innerHTML = draft.titleHtml ?? "";
            if (summaryEditorRef.current) summaryEditorRef.current.innerHTML = draft.summaryHtml ?? "";
            if (contentEditorRef.current) contentEditorRef.current.innerHTML = draft.contentHtml ?? "";
          });
        }
      } catch (error) {
        console.error("Unable to restore the unfinished news form:", error);
      } finally {
        if (active) draftHydratedRef.current = true;
      }
    }

    void restoreDraft();
    return () => {
      active = false;
    };
  }, [draftStorageKey, existingNews?.id]);

  // Autosave locally only; this does not create or update any Firestore record.
  useEffect(() => {
    if (existingNews?.id || !draftHydratedRef.current) return;
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      return;
    }

    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    draftSaveTimerRef.current = setTimeout(() => {
      const snapshot: PersistedNewsFormDraft = {
        title, titleHtml, slug, slugEdited, categoryId, categoryName,
        summary, summaryHtml, content, contentHtml, selectedReporter, location,
        existingImageUrl, seoTitle, metaDescription, focusKeyword, ogTitle,
        ogDescription, selectedTags, tagSearch, image, croppedImage,
        inlineImageForCrop, cropOpen, cropZoom, cropPan, cropAspectRatio,
        cropMode, customCropRect, cropSourceSize, cropTarget,
      };
      void saveNewsFormDraft(draftStorageKey, snapshot).catch((error) => {
        console.error("Unable to autosave the unfinished news form:", error);
      });
    }, 300);

    return () => {
      if (draftSaveTimerRef.current) {
        clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
    };
  }, [
    draftStorageKey, existingNews?.id, title, titleHtml, slug, slugEdited,
    categoryId, categoryName, summary, summaryHtml, content, contentHtml,
    selectedReporter, location, existingImageUrl, seoTitle, metaDescription,
    focusKeyword, ogTitle, ogDescription, selectedTags, tagSearch, image,
    croppedImage, inlineImageForCrop, cropOpen, cropZoom, cropPan,
    cropAspectRatio, cropMode, customCropRect, cropSourceSize, cropTarget,
  ]);

  // contentEditable must remain DOM-managed while the user types. Replacing
  // innerHTML on every React render resets the selection and sends the caret
  // back to the beginning of the article.
  useEffect(() => {
    const titleEditor = titleEditorRef.current;
    const summaryEditor = summaryEditorRef.current;
    const contentEditor = contentEditorRef.current;

    if (titleEditor) {
      titleEditor.innerHTML = richFieldAsHtml(
        existingNews?.titleHtml,
        existingNews?.title ?? ""
      );
    }
    if (summaryEditor) {
      summaryEditor.innerHTML = richFieldAsHtml(
        existingNews?.summaryHtml,
        existingNews?.summary ?? ""
      );
    }
    if (contentEditor) contentEditor.innerHTML = contentAsHtml(existingNews);
  }, [existingNews?.id]);

  useEffect(() => {
    let active = true;

    async function loadOptions() {
      setOptionsLoading(true);

      try {
        const response = await fetch("/api/news", {
          method: "GET",
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Unable to load categories and tags.");
        }

        if (active) {
          setCategories(result.categories ?? []);
          setAvailableTags(result.tags ?? []);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load categories and tags."
          );
        }
      } finally {
        if (active) setOptionsLoading(false);
      }
    }

    void loadOptions();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!imagePreview) return;
    return () => URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  useEffect(() => {
    if (!croppedImagePreview) return;
    return () => URL.revokeObjectURL(croppedImagePreview);
  }, [croppedImagePreview]);

  useEffect(() => {
    if (!inlineImageForCropPreview) return;
    return () => URL.revokeObjectURL(inlineImageForCropPreview);
  }, [inlineImageForCropPreview]);

  function toggleTag(id: string) {
    setSelectedTags((current) =>
      current.includes(id)
        ? current.filter((tag) => tag !== id)
        : current.length >= 15
          ? current
          : [...current, id]
    );
  }

  function chooseImage(file?: File) {
    setError("");
    setMessage("");

    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please choose a JPG, PNG or WEBP image.");
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setError("Image size must be 4 MB or less.");
      return;
    }

    setImage(file);
    setImagePreview(URL.createObjectURL(file));
    setInlineImageForCrop(null);
    setInlineImageForCropPreview("");
    setCroppedImage(null);
    setCroppedImagePreview("");
    setCropTarget("featured");
    setCropAspectRatio(16 / 9);
    setCropMode("preset");
    setCustomCropRect({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
    setCropSourceSize(null);
    setCropZoom(1);
    setCropPan({ x: 0, y: 0 });
    setCropOpen(true);
  }

  function chooseInlineImage(file?: File) {
    setError("");
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please choose a JPG, PNG or WEBP inline image.");
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setError("Inline image size must be 4 MB or less.");
      return;
    }

    setInlineImageForCrop(file);
    setInlineImageForCropPreview(URL.createObjectURL(file));
    setCropTarget("inline");
    setCropAspectRatio(16 / 9);
    setCropMode("preset");
    setCustomCropRect({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
    setCropSourceSize(null);
    setCropZoom(1);
    setCropPan({ x: 0, y: 0 });
    setCropOpen(true);
  }

  async function cropImage() {
    const activeFile = cropTarget === "inline" ? inlineImageForCrop : image;
    const activePreview = cropTarget === "inline" ? inlineImageForCropPreview : imagePreview;
    if (!activePreview || !activeFile) return;

    setCropLoading(true);
    setError("");

    try {
      const source = new window.Image();

      await new Promise<void>((resolve, reject) => {
        source.onload = () => resolve();
        source.onerror = () => reject(new Error("Unable to load image."));
        source.src = activePreview;
      });

      let cropX: number;
      let cropY: number;
      let cropWidth: number;
      let cropHeight: number;
      let targetWidth: number;
      let targetHeight: number;

      if (cropMode === "custom") {
        // Custom mode crops the exact freely positioned/resized selection.
        const rect = customCropRect;
        if (rect.width < 0.05 || rect.height < 0.05) {
          throw new Error("Please select a larger crop area before applying the crop.");
        }

        cropX = rect.x * source.width;
        cropY = rect.y * source.height;
        cropWidth = rect.width * source.width;
        cropHeight = rect.height * source.height;

        // Preserve the custom selection's aspect ratio and cap output dimensions.
        const outputScale = Math.min(1, 1600 / Math.max(cropWidth, cropHeight));
        targetWidth = Math.max(1, Math.round(cropWidth * outputScale));
        targetHeight = Math.max(1, Math.round(cropHeight * outputScale));
      } else {
        // Existing preset crop behavior (16:9, 4:3 and 1:1) remains unchanged.
        const targetRatio = cropTarget === "featured" ? 16 / 9 : cropAspectRatio;
        targetWidth = targetRatio === 1 ? 1080 : 1280;
        targetHeight = Math.round(targetWidth / targetRatio);
        const sourceRatio = source.width / source.height;

        let baseCropWidth: number;
        let baseCropHeight: number;
        if (sourceRatio > targetRatio) {
          baseCropHeight = source.height;
          baseCropWidth = source.height * targetRatio;
        } else {
          baseCropWidth = source.width;
          baseCropHeight = source.width / targetRatio;
        }

        cropWidth = baseCropWidth / cropZoom;
        cropHeight = baseCropHeight / cropZoom;
        cropX = (source.width - cropWidth) * ((cropPan.x + 1) / 2);
        cropY = (source.height - cropHeight) * ((cropPan.y + 1) / 2);
      }

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Your browser could not create the cropped image.");
      }

      context.drawImage(
        source,
        cropX,
        cropY,
        cropWidth,
        cropHeight,
        0,
        0,
        targetWidth,
        targetHeight
      );

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.9)
      );
      if (!blob) throw new Error("Unable to crop the selected image.");

      const output = new File(
        [blob],
        `${activeFile.name.replace(/\.[^.]+$/, "")}-cropped.jpg`,
        { type: "image/jpeg" }
      );

      if (output.size > MAX_IMAGE_SIZE) {
        throw new Error("The cropped image is larger than 4 MB. Please reduce its dimensions or choose another image.");
      }

      if (cropTarget === "featured") {
        setCroppedImage(output);
        setCroppedImagePreview(URL.createObjectURL(output));
      } else {
        await uploadInlineImage(output);
        setInlineImageForCrop(null);
        setInlineImageForCropPreview("");
      }
      setCropOpen(false);
      setCropPan({ x: 0, y: 0 });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Image cropping failed."
      );
    } finally {
      setCropLoading(false);
    }
  }

  function syncTitleContent() {
    const editor = titleEditorRef.current;
    if (!editor) return;
    const html = editor.innerHTML;
    const text = (editor.innerText || editor.textContent || "").replace(/\u00a0/g, " ").trim();
    setTitleHtml(html);
    setTitle(text);
    if (!slugEdited) setSlug(makeSlug(text));
  }

  function syncSummaryContent() {
    const editor = summaryEditorRef.current;
    if (!editor) return;
    setSummaryHtml(editor.innerHTML);
    setSummary((editor.innerText || editor.textContent || "").replace(/\u00a0/g, " ").trim());
  }

  function syncEditorContent() {
    const editor = contentEditorRef.current;
    if (!editor) return;
    setContentHtml(editor.innerHTML);
    setContent((editor.innerText || editor.textContent || "").replace(/\u00a0/g, " ").trim());
  }

  type RichEditorTarget = "title" | "summary" | "content";

  function runRichCommand(target: RichEditorTarget, command: string, value?: string) {
    const editor = target === "title"
      ? titleEditorRef.current
      : target === "summary"
        ? summaryEditorRef.current
        : contentEditorRef.current;
    editor?.focus();
    document.execCommand(command, false, value);
    if (target === "title") syncTitleContent();
    else if (target === "summary") syncSummaryContent();
    else syncEditorContent();
  }

  function runEditorCommand(command: string, value?: string) {
    runRichCommand("content", command, value);
  }

  function addHyperlink() {
    const rawUrl = window.prompt("Enter the link URL (https://...):");
    if (!rawUrl) return;
    let url: URL;
    try {
      url = new URL(rawUrl.trim());
    } catch {
      setError("Please enter a valid link URL.");
      return;
    }
    if (!["https:", "http:"].includes(url.protocol)) {
      setError("Only HTTP and HTTPS links are allowed.");
      return;
    }
    setError("");
    runEditorCommand("createLink", url.toString());
  }

  function addYoutubeVideo() {
    const rawUrl = window.prompt("Paste a YouTube video or Shorts link:");
    if (!rawUrl) return;
    try {
      const url = new URL(rawUrl.trim());
      let videoId = "";
      if (url.hostname === "youtu.be") videoId = url.pathname.split("/").filter(Boolean)[0] ?? "";
      else if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"].includes(url.hostname)) {
        videoId = url.searchParams.get("v") ?? url.pathname.match(/\/(?:shorts|embed|live)\/([^/?]+)/)?.[1] ?? "";
      }
      if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
        throw new Error("Please enter a valid YouTube video or Shorts URL.");
      }
      const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
      contentEditorRef.current?.focus();
      document.execCommand(
        "insertHTML",
        false,
        `<p><a href="${watchUrl}" target="_blank" rel="noopener noreferrer">▶ Watch YouTube video</a></p><p><br></p>`
      );
      syncEditorContent();
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add this YouTube link.");
    }
  }

  function insertTwoColumns() {
    contentEditorRef.current?.focus();
    document.execCommand(
      "insertHTML",
      false,
      `<table class="news-content-columns"><tbody><tr><td><p>Write the first column here...</p></td><td><p>Write the second column here...</p></td></tr></tbody></table><p><br></p>`
    );
    syncEditorContent();
  }

  function startCropDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (cropLoading) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    cropDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: cropPan.x,
      panY: cropPan.y,
    };
  }

  function moveCropDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = cropDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const nextX = drag.panX - (event.clientX - drag.startX) / Math.max(rect.width / 2, 1);
    const nextY = drag.panY - (event.clientY - drag.startY) / Math.max(rect.height / 2, 1);
    setCropPan({
      x: Math.max(-1, Math.min(1, nextX)),
      y: Math.max(-1, Math.min(1, nextY)),
    });
  }

  function endCropDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (cropDragRef.current?.pointerId !== event.pointerId) return;
    cropDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function startCustomCropInteraction(event: ReactPointerEvent<HTMLDivElement>) {
    if (cropLoading) return;
    event.preventDefault();

    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;

    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    const pointX = clamp((event.clientX - bounds.left) / bounds.width);
    const pointY = clamp((event.clientY - bounds.top) / bounds.height);
    const target = event.target as HTMLElement;
    const handle = target.dataset.cropHandle ?? "";
    const insideSelection = Boolean(target.closest("[data-crop-selection='true']"));
    const mode: CustomCropInteraction["mode"] = handle
      ? "resize"
      : insideSelection
        ? "move"
        : "draw";

    const startRect = mode === "draw"
      ? { x: pointX, y: pointY, width: 0, height: 0 }
      : { ...customCropRect };

    if (mode === "draw") {
      setCustomCropRect(startRect);
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    customCropInteractionRef.current = {
      pointerId: event.pointerId,
      mode,
      handle,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startRect,
    };
  }

  function moveCustomCropInteraction(event: ReactPointerEvent<HTMLDivElement>) {
    const interaction = customCropInteractionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;

    const dx = (event.clientX - interaction.startClientX) / bounds.width;
    const dy = (event.clientY - interaction.startClientY) / bounds.height;
    const start = interaction.startRect;
    const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
    const minSize = 0.05;

    if (interaction.mode === "draw") {
      const currentX = clamp(start.x + dx);
      const currentY = clamp(start.y + dy);
      setCustomCropRect({
        x: Math.min(start.x, currentX),
        y: Math.min(start.y, currentY),
        width: Math.abs(currentX - start.x),
        height: Math.abs(currentY - start.y),
      });
      return;
    }

    if (interaction.mode === "move") {
      setCustomCropRect({
        ...start,
        x: clamp(start.x + dx, 0, 1 - start.width),
        y: clamp(start.y + dy, 0, 1 - start.height),
      });
      return;
    }

    let left = start.x;
    let top = start.y;
    let right = start.x + start.width;
    let bottom = start.y + start.height;

    if (interaction.handle.includes("w")) left = clamp(start.x + dx, 0, right - minSize);
    if (interaction.handle.includes("e")) right = clamp(start.x + start.width + dx, left + minSize, 1);
    if (interaction.handle.includes("n")) top = clamp(start.y + dy, 0, bottom - minSize);
    if (interaction.handle.includes("s")) bottom = clamp(start.y + start.height + dy, top + minSize, 1);

    setCustomCropRect({ x: left, y: top, width: right - left, height: bottom - top });
  }

  function endCustomCropInteraction(event: ReactPointerEvent<HTMLDivElement>) {
    if (customCropInteractionRef.current?.pointerId !== event.pointerId) return;
    customCropInteractionRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  async function uploadInlineImage(file?: File) {
    if (!file) return;
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > MAX_IMAGE_SIZE) {
      setError("Inline image must be JPG, PNG or WEBP and no larger than 4 MB.");
      return;
    }

    setLoading(true);
    try {
      const form = new FormData();
      form.append("image", file);
      const response = await fetch("/api/news/assets", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to upload inline image.");

      contentEditorRef.current?.focus();
      document.execCommand(
        "insertHTML",
        false,
        `<p><img src="${String(result.url).replaceAll('"', "&quot;")}" alt="${escapeEditorHtml(file.name)}"></p><p><br></p>`
      );
      syncEditorContent();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to upload inline image.");
    } finally {
      setLoading(false);
      if (inlineImageInputRef.current) inlineImageInputRef.current.value = "";
    }
  }

  function resetForm() {
    skipNextDraftSaveRef.current = true;
    void deleteNewsFormDraft(draftStorageKey);
    setTitle("");
    setTitleHtml("");
    setSlug("");
    setSlugEdited(false);
    setCategoryId("");
    setCategoryName("");
    setSummary("");
    setSummaryHtml("");
    setContent("");
    setContentHtml("");
    setSelectedReporter("");
    setLocation("");
    setImagePreview("");
    setInlineImageForCrop(null);
    setInlineImageForCropPreview("");
    setCroppedImagePreview("");
    if (titleEditorRef.current) titleEditorRef.current.innerHTML = "";
    if (summaryEditorRef.current) summaryEditorRef.current.innerHTML = "";
    if (contentEditorRef.current) contentEditorRef.current.innerHTML = "";
    setExistingImageUrl("");
    setSelectedTags([]);
    setTagSearch("");
    setImage(null);
    setCroppedImage(null);
    setCroppedImagePreview("");
    setCropOpen(false);
    setCropZoom(1);
    setCropPan({ x: 0, y: 0 });
    setCropTarget("featured");
    setCropAspectRatio(16 / 9);
    setCropMode("preset");
    setCustomCropRect({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
    setCropSourceSize(null);
    customCropInteractionRef.current = null;
    setCropLoading(false);
    setSeoTitle("");
    setMetaDescription("");
    setFocusKeyword("");
    setOgTitle("");
    setOgDescription("");

    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function saveNews(
    event: FormEvent<HTMLFormElement>,
    action: NewsAction
  ) {
    event.preventDefault();

    if (loading) return;

    setMessage("");
    setError("");

    const titleEditor = titleEditorRef.current;
    const summaryEditor = summaryEditorRef.current;
    const editor = contentEditorRef.current;
    const currentTitleHtml = titleEditor?.innerHTML ?? titleHtml;
    const currentTitle = titleEditor
      ? htmlToPlainText(currentTitleHtml)
      : title.trim();
    const currentSummaryHtml = summaryEditor?.innerHTML ?? summaryHtml;
    const currentSummary = summaryEditor
      ? htmlToPlainText(currentSummaryHtml)
      : summary.trim();
    const currentContentHtml = editor?.innerHTML ?? contentHtml;
    const currentContent = editor
      ? htmlToPlainText(currentContentHtml)
      : content.trim();

    if (!selectedReporter) {
      setError("Please select a reporter.");
      return;
    }

    if (!currentTitle || !categoryId || !currentSummary || !currentContent) {
      setError("Please complete the headline, category, summary and article content.");
      return;
    }

    if (!existingImageUrl && (!image || !croppedImage)) {
      setError("A featured image is required. Please choose and crop an image.");
      return;
    }

    if (!slug.trim()) {
      setError("Please enter a valid article URL slug.");
      return;
    }

    if (currentTitle.length > 180 || currentSummary.length > 500 || currentContent.length > 50000) {
      setError("Headline, short description or article content exceeds its character limit.");
      return;
    }

    if (metaDescription.length > 300) {
      setError("Meta description must be 300 characters or less.");
      return;
    }

    setLoading(true);

    try {
      const formData = new FormData();

      formData.append("title", currentTitle);
      formData.append("titleHtml", currentTitleHtml);
      formData.append("slug", slug.trim());
      formData.append("categoryId", categoryId);
      formData.append("category", categoryName);
      formData.append("reporterName", selectedReporter);
      formData.append("location", location.trim());
      formData.append("summary", currentSummary);
      formData.append("summaryHtml", currentSummaryHtml);
      formData.append("content", currentContent);
      formData.append("contentHtml", currentContentHtml);
      formData.append("tags", JSON.stringify(selectedTags));
      formData.append("seoTitle", seoTitle.trim());
      formData.append("metaDescription", metaDescription.trim());
      formData.append("focusKeyword", focusKeyword.trim());
      formData.append("ogTitle", ogTitle.trim());
      formData.append("ogDescription", ogDescription.trim());
      formData.append("action", action);
      if (croppedImage) formData.append("image", croppedImage);
      if (existingNews?.id) formData.append("id", existingNews.id);

      const response = await fetch(
        existingNews?.id ? "/api/cms/news" : "/api/news",
        {
          method: existingNews?.id ? "PATCH" : "POST",
          body: formData,
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to save news.");
      }

      setMessage(result.message || "News saved successfully.");
      if (existingNews?.id) {
        onSaved?.();
      } else {
        resetForm();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    const submitEvent = event.nativeEvent as SubmitEvent;
    const submitter = submitEvent.submitter as HTMLButtonElement | null;

    const action: NewsAction =
      submitter?.dataset.action === "submit" ? "submit" : "draft";

    void saveNews(event, action);
  }

  const filteredTags = availableTags.filter((tag) =>
    tag.name.toLowerCase().includes(tagSearch.toLowerCase())
  );

  return (
    <section className="news-editor">
      <div className="news-editor-heading">
        <div>
          <span className="cms-eyebrow">EDITORIAL MANAGEMENT</span>
          <h1>{existingNews ? "Edit News" : "Write News"}</h1>
          <p>{existingNews ? "Update this article without changing its existing publication status." : "Create and prepare a news article for Shah Times."}</p>
        </div>

        <div className="news-editor-author">
          <span>Reporter byline preview</span>
          <strong>{selectedReporter || user.name || user.email}</strong>
          <small>{existingNews?.reporterProfile?.designation || user.reporterDesignation || "Shah Times Reporter"}</small>
          <small>{existingNews?.reporterProfile?.bio || user.reporterBio || "शाह टाइम्स के वरिष्ठ संवाददाता। स्थानीय, राजनीतिक, अपराध, शिक्षा एवं सामाजिक विषयों पर नियमित रिपोर्टिंग।"}</small>
        </div>
        {existingNews && onCancel && (
          <button type="button" onClick={onCancel} className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <ArrowLeft size={16} /> Back to news
          </button>
        )}
      </div>

      {message && (
        <div className="news-alert news-alert-success">
          <CheckCircle2 size={19} />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="news-alert news-alert-error">
          <AlertCircle size={19} />
          <span>{error}</span>
        </div>
      )}

      <form className="news-editor-form" onSubmit={handleFormSubmit}>
        <div className="news-editor-main">
          <div className="news-form-card">
            <div className="news-form-card-heading">
              <Newspaper size={19} />
              <h2>Article Details</h2>
            </div>

            <div className="news-field">
              <span>News Headline <b>*</b></span>
              <div className="news-rich-toolbar" aria-label="Headline formatting">
                <button type="button" title="Bold" aria-label="Bold headline" onMouseDown={(event) => event.preventDefault()} onClick={() => runRichCommand("title", "bold")}><Bold size={16} /></button>
                <button type="button" title="Italic" aria-label="Italic headline" onMouseDown={(event) => event.preventDefault()} onClick={() => runRichCommand("title", "italic")}><Italic size={16} /></button>
                <span className="news-rich-toolbar-divider" />
                <Palette size={15} aria-hidden="true" />
                {[["#7f1d1d", "Dark red"], ["#b45309", "Gold"], ["#1d4ed8", "Blue"], ["#15803d", "Green"], ["#334155", "Slate"]].map(([color, label]) => (
                  <button key={color} type="button" title={`Text colour: ${label}`} aria-label={`Text colour ${label}`} className="news-color-swatch" style={{ backgroundColor: color }} onMouseDown={(event) => event.preventDefault()} onClick={() => runRichCommand("title", "foreColor", color)} />
                ))}
              </div>
              <div
                ref={titleEditorRef}
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-label="News headline"
                aria-multiline="false"
                onInput={syncTitleContent}
                onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
                data-placeholder="Enter the Hindi news headline"
                className="news-rich-editor news-rich-field news-headline-editor"
                style={{ minHeight: 48, maxHeight: 110, overflowY: "auto", padding: "12px 13px", border: "1px solid #e8ddd3", borderRadius: 8, background: "#fff", lineHeight: 1.5 }}
              />
              <small>{title.length}/180 characters · Select text to apply formatting and colour.</small>
            </div>

            <label className="news-field">
              <span>Article URL Slug <b>*</b></span>
              <input
                value={slug}
                onChange={(event) => {
                  setSlugEdited(true);
                  setSlug(makeSlug(event.target.value));
                }}
                placeholder="article-url-slug"
                maxLength={120}
                required
              />
              <small>Generated from the headline. You can edit it.</small>
            </label>

            <div className="news-field">
              <span>Short Description <b>*</b></span>
              <div className="news-rich-toolbar" aria-label="Short description formatting">
                <button type="button" title="Bold" aria-label="Bold short description" onMouseDown={(event) => event.preventDefault()} onClick={() => runRichCommand("summary", "bold")}><Bold size={16} /></button>
                <button type="button" title="Italic" aria-label="Italic short description" onMouseDown={(event) => event.preventDefault()} onClick={() => runRichCommand("summary", "italic")}><Italic size={16} /></button>
                <button type="button" title="Underline" aria-label="Underline short description" onMouseDown={(event) => event.preventDefault()} onClick={() => runRichCommand("summary", "underline")}><Underline size={16} /></button>
                <span className="news-rich-toolbar-divider" />
                <Palette size={15} aria-hidden="true" />
                {[["#7f1d1d", "Dark red"], ["#b45309", "Gold"], ["#1d4ed8", "Blue"], ["#15803d", "Green"], ["#334155", "Slate"]].map(([color, label]) => (
                  <button key={color} type="button" title={`Text colour: ${label}`} aria-label={`Text colour ${label}`} className="news-color-swatch" style={{ backgroundColor: color }} onMouseDown={(event) => event.preventDefault()} onClick={() => runRichCommand("summary", "foreColor", color)} />
                ))}
              </div>
              <div
                ref={summaryEditorRef}
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-label="Short news description"
                aria-multiline="true"
                onInput={syncSummaryContent}
                data-placeholder="Write a short description for the news card..."
                className="news-rich-editor news-rich-field news-summary-editor"
                style={{ minHeight: 88, maxHeight: 220, overflowY: "auto", padding: "12px 13px", border: "1px solid #e8ddd3", borderRadius: 8, background: "#fff", lineHeight: 1.7 }}
              />
              <small>{summary.length}/500 characters · Select text to apply formatting and colour.</small>
            </div>

            <div className="news-field">
              <span>Full News Content <b>*</b></span>
              <div className="overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-amber-600 focus-within:ring-2 focus-within:ring-amber-100">
                <div className="news-rich-toolbar news-rich-toolbar-full" aria-label="Full article formatting">
                  <button type="button" title="Bold" aria-label="Bold" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("bold")}><Bold size={17} /></button>
                  <button type="button" title="Italic" aria-label="Italic" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("italic")}><Italic size={17} /></button>
                  <button type="button" title="Underline" aria-label="Underline" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("underline")}><Underline size={17} /></button>
                  <span className="news-rich-toolbar-divider" />
                  <button type="button" title="Heading 2" aria-label="Heading 2" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("formatBlock", "<h2>")}><Heading2 size={17} /></button>
                  <button type="button" title="Heading 3" aria-label="Heading 3" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("formatBlock", "<h3>")}><Heading3 size={17} /></button>
                  <button type="button" title="Block quote" aria-label="Block quote" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("formatBlock", "<blockquote>")}><Quote size={17} /></button>
                  <span className="news-rich-toolbar-divider" />
                  <button type="button" title="Bulleted list" aria-label="Bulleted list" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("insertUnorderedList")}><List size={17} /></button>
                  <button type="button" title="Numbered list" aria-label="Numbered list" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("insertOrderedList")}><ListOrdered size={17} /></button>
                  <span className="news-rich-toolbar-divider" />
                  <Palette size={15} aria-hidden="true" />
                  {[["#7f1d1d", "Dark red"], ["#b45309", "Gold"], ["#1d4ed8", "Blue"], ["#15803d", "Green"], ["#334155", "Slate"]].map(([color, label]) => (
                    <button key={color} type="button" title={`Text colour: ${label}`} aria-label={`Text colour ${label}`} className="news-color-swatch" style={{ backgroundColor: color }} onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("foreColor", color)} />
                  ))}
                  <span className="news-rich-toolbar-divider" />
                  <button type="button" title="Insert hyperlink" aria-label="Insert hyperlink" onMouseDown={(event) => event.preventDefault()} onClick={addHyperlink}><Link2 size={17} /></button>
                  <button type="button" title="Insert YouTube video link" aria-label="Insert YouTube video link" onMouseDown={(event) => event.preventDefault()} onClick={addYoutubeVideo}><Video size={18} /></button>
                  <button type="button" title="Insert two columns" aria-label="Insert two columns" onMouseDown={(event) => event.preventDefault()} onClick={insertTwoColumns}><Columns2 size={17} /></button>
                  <button type="button" title="Add image inside article" aria-label="Add image inside article" onMouseDown={(event) => event.preventDefault()} onClick={() => inlineImageInputRef.current?.click()}><ImageIcon size={17} /> <span>Insert image</span></button>
                  <input ref={inlineImageInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => chooseInlineImage(event.target.files?.[0])} />
                </div>
                <div
                  ref={contentEditorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onInput={syncEditorContent}
                  data-placeholder="यहाँ पूरा समाचार लिखें..."
                  className="news-rich-editor min-h-[320px] max-h-[720px] overflow-y-auto px-4 py-4 text-sm leading-8 text-slate-800 outline-none"
                />
              </div>
              <small>{content.length}/50000 characters · Select text before formatting. Add quotes, headings, colours, links, YouTube videos, images or a two-column section.</small>
            </div>
          </div>

          <div className="news-form-card">
            <div className="news-form-card-heading">
              <ImagePlus size={19} />
              <h2>Featured Image <b>*</b></h2>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="news-hidden-input"
              onChange={(event) => chooseImage(event.target.files?.[0])}
            />

            {croppedImage ? (
              <div className="news-cropped-preview">
                <img src={croppedImagePreview} alt="Cropped featured image preview" />
                <div>
                  <strong>{croppedImage.name}</strong>
                  <span>16:9 · Cropped · Ready to upload</span>
                  <button
                    type="button"
                    className="news-text-action"
                    onClick={() => {
                      setCroppedImage(null);
                      setCroppedImagePreview("");
                      setImage(null);
                      setImagePreview("");
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                  >
                    <X size={15} /> Remove image
                  </button>
                </div>
              </div>
            ) : existingImageUrl ? (
              <div className="news-cropped-preview">
                <img src={existingImageUrl} alt="Current featured image" />
                <div>
                  <strong>Current featured image</strong>
                  <span>Keep this image or replace it.</span>
                  <button type="button" className="news-text-action" onClick={() => {
                    setExistingImageUrl("");
                    fileInputRef.current?.click();
                  }}>
                    <ImagePlus size={15} /> Replace image
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="news-image-upload"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={30} />
                <strong>Choose featured image</strong>
                <span>JPG, PNG or WEBP · Maximum 4 MB · Required</span>
              </button>
            )}

            {image && !croppedImage && (
              <button
                type="button"
                className="news-submit-button news-draft-button"
                onClick={() => setCropOpen(true)}
              >
                <Crop size={17} /> Crop selected image
              </button>
            )}
          </div>

          <div className="news-form-card">
            <div className="news-form-card-heading">
              <Globe size={19} />
              <h2>SEO Settings</h2>
            </div>

            <label className="news-field">
              <span>SEO Title</span>
              <input
                value={seoTitle}
                onChange={(event) => setSeoTitle(event.target.value)}
                placeholder={title || "Enter SEO title"}
                maxLength={180}
              />
              <small>{seoTitle.length}/180 characters. Leave blank to use the headline.</small>
            </label>

            <label className="news-field">
              <span>Meta Description</span>
              <textarea
                value={metaDescription}
                onChange={(event) => setMetaDescription(event.target.value)}
                placeholder="Write a search-engine description for this article..."
                rows={3}
                maxLength={300}
              />
              <small>{metaDescription.length}/300 characters.</small>
            </label>

            <label className="news-field">
              <span>Focus Keyword</span>
              <input
                value={focusKeyword}
                onChange={(event) => setFocusKeyword(event.target.value)}
                placeholder="Main keyword for this article"
                maxLength={100}
              />
            </label>

            <label className="news-field">
              <span>Open Graph Title</span>
              <input
                value={ogTitle}
                onChange={(event) => setOgTitle(event.target.value)}
                placeholder="Title shown when shared on social media"
                maxLength={180}
              />
            </label>

            <label className="news-field">
              <span>Open Graph Description</span>
              <textarea
                value={ogDescription}
                onChange={(event) => setOgDescription(event.target.value)}
                placeholder="Description shown when shared on social media"
                rows={3}
                maxLength={300}
              />
            </label>
          </div>
        </div>

        <aside className="news-editor-sidebar">
          <div className="news-form-card">
            <div className="news-form-card-heading">
              <Newspaper size={19} />
              <h2>Publishing Details</h2>
            </div>

            <label className="news-field">
              <span>Reporter <b>*</b></span>
              <select
                value={selectedReporter}
                onChange={(event) => setSelectedReporter(event.target.value)}
                required
              >
                <option value="">Select reporter</option>
                {reporterOptions.map((reporter) => (
                  <option key={reporter} value={reporter}>
                    {reporter}
                  </option>
                ))}
              </select>
            </label>

            <label className="news-field">
              <span>Location</span>
              <input
                type="text"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="Enter news location"
                maxLength={150}
              />
            </label>

            <label className="news-field">
              <span>Category <b>*</b></span>
              <select
                value={categoryId}
                disabled={optionsLoading}
                onChange={(event) => {
                  const selected = categories.find(
                    (item) => item.id === event.target.value
                  );

                  setCategoryId(selected?.id ?? "");
                  setCategoryName(selected?.name ?? "");
                }}
                required
              >
                <option value="">
                  {optionsLoading ? "Loading categories..." : "Select category"}
                </option>
                {categories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              {!optionsLoading && categories.length === 0 && (
                <small>No categories found. Admin must add categories first.</small>
              )}
            </label>

            <div className="news-field">
              <span>Tags</span>
              <div className="news-tag-search">
                <Search size={15} />
                <input
                  value={tagSearch}
                  onChange={(event) => setTagSearch(event.target.value)}
                  placeholder="Search tags..."
                />
              </div>

              <div className="news-tag-list">
                {filteredTags.map((tag) => (
                  <label key={tag.id} className="news-tag-option">
                    <input
                      type="checkbox"
                      checked={selectedTags.includes(tag.id)}
                      onChange={() => toggleTag(tag.id)}
                    />
                    <span>{tag.name}</span>
                  </label>
                ))}

                {!optionsLoading && filteredTags.length === 0 && (
                  <small>No tags found.</small>
                )}
              </div>

              <small>{selectedTags.length}/15 tags selected</small>
            </div>

            <div className="news-selected-tags">
              <Tags size={15} />
              <span>{selectedTags.length} tags selected</span>
            </div>

            <div className="news-workflow-note">
              <strong>Submission Workflow</strong>
              <p>
                Save as Draft to continue later. Admins can publish immediately; reporters and verifiers submit for editorial review.
              </p>
              <span>Draft → Pending Verification → Approved → Published</span>
            </div>

            {existingNews ? (
              <button
                type="submit"
                data-action="draft"
                className="news-submit-button news-review-button"
                disabled={loading || optionsLoading}
              >
                <Save size={17} />
                {loading ? "Saving..." : "Save Changes"}
              </button>
            ) : (
              <>
                <button
                  type="submit"
                  data-action="draft"
                  className="news-submit-button news-draft-button"
                  disabled={loading || optionsLoading}
                >
                  <Save size={17} />
                  {loading ? "Saving..." : "Save as Draft"}
                </button>

                <button
                  type="submit"
                  data-action="submit"
                  className="news-submit-button news-review-button"
                  disabled={loading || optionsLoading}
                >
                  <Send size={17} />
                  {loading ? (user.role === "admin" ? "Publishing..." : "Submitting...") : (user.role === "admin" ? "Publish Now" : "Submit for Verification")}
                </button>
              </>
            )}
          </div>

          <div className="news-form-card news-seo-preview">
            <div className="news-form-card-heading">
              <Eye size={18} />
              <h2>Search Preview</h2>
            </div>
            <strong>{seoTitle || title || "Article title"}</strong>
            <span>Shah Times</span>
            <p>{metaDescription || summary || "Your article description will appear here."}</p>
            <small>/news/{slug || "article-url"}</small>
          </div>
        </aside>
      </form>

      {cropOpen && (cropTarget === "featured" ? imagePreview : inlineImageForCropPreview) && (
        <div className="news-crop-overlay">
          <div className="news-crop-modal">
            <div className="news-crop-heading">
              <div>
                <strong>{cropTarget === "featured" ? "Crop Featured Image" : "Crop Article Image"}</strong>
                <span>{cropMode === "custom" ? "Draw, move or resize the crop selection freely." : "Choose a preset crop ratio or switch to Custom."}</span>
              </div>
              <button
                type="button"
                onClick={() => { cropDragRef.current = null; customCropInteractionRef.current = null; setCropOpen(false); }}
                aria-label="Close cropper"
              >
                <X size={20} />
              </button>
            </div>

            <div className="news-crop-ratios" aria-label="Crop aspect ratio">
              {(cropTarget === "featured"
                ? [{ label: "16:9", ratio: 16 / 9 }]
                : [{ label: "16:9", ratio: 16 / 9 }, { label: "4:3", ratio: 4 / 3 }, { label: "1:1", ratio: 1 }]
              ).map((option) => (
                <button
                  key={option.label}
                  type="button"
                  className={cropMode === "preset" && cropAspectRatio === option.ratio ? "active" : ""}
                  onClick={() => {
                    setCropMode("preset");
                    setCropAspectRatio(option.ratio);
                    setCropPan({ x: 0, y: 0 });
                    setCropZoom(1);
                  }}
                >
                  {option.label}
                </button>
              ))}
              <button
                type="button"
                className={cropMode === "custom" ? "active" : ""}
                onClick={() => {
                  setCropMode("custom");
                  setCustomCropRect({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
                  setCropZoom(1);
                  setCropPan({ x: 0, y: 0 });
                }}
              >
                Custom
              </button>
            </div>

            <div className="news-crop-stage">
              {cropMode === "preset" ? (
                <>
                  <div
                    className="news-crop-frame news-crop-frame-draggable"
                    style={{ aspectRatio: String(cropTarget === "featured" ? 16 / 9 : cropAspectRatio), touchAction: "none", cursor: cropLoading ? "wait" : "grab" }}
                    onPointerDown={startCropDrag}
                    onPointerMove={moveCropDrag}
                    onPointerUp={endCropDrag}
                    onPointerCancel={endCropDrag}
                  >
                    <img
                      src={cropTarget === "featured" ? imagePreview : inlineImageForCropPreview}
                      alt="Image crop preview"
                      draggable={false}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        objectPosition: `${(0.5 + cropPan.x / 2) * 100}% ${(0.5 + cropPan.y / 2) * 100}%`,
                        transform: `scale(${cropZoom})`,
                        userSelect: "none",
                        pointerEvents: "none",
                      }}
                    />
                    <span className="news-crop-drag-hint">Drag to reposition</span>
                  </div>
                  <label className="news-crop-zoom">
                    <ZoomIn size={17} />
                    <span>Zoom</span>
                    <input
                      type="range"
                      min="1"
                      max="3"
                      step="0.05"
                      value={cropZoom}
                      onChange={(event) => setCropZoom(Number(event.target.value))}
                    />
                    <strong>{cropZoom.toFixed(2)}x</strong>
                  </label>
                  <p className="news-crop-hint">Drag the photo inside the frame to position it. The existing preset crop and zoom controls are unchanged.</p>
                </>
              ) : (
                <div
                  className="news-crop-custom-image"
                  style={{
                    position: "relative",
                    width: `min(100%, ${Math.min(640, 360 * ((cropSourceSize?.width ?? 16) / (cropSourceSize?.height ?? 9)))}px)`,
                    aspectRatio: cropSourceSize ? `${cropSourceSize.width} / ${cropSourceSize.height}` : "16 / 9",
                    maxHeight: 360,
                    margin: "0 auto",
                    overflow: "hidden",
                    background: "#211d1c",
                    border: "1px solid #e4c98e",
                    touchAction: "none",
                    cursor: cropLoading ? "wait" : "crosshair",
                    userSelect: "none",
                  }}
                  onPointerDown={startCustomCropInteraction}
                  onPointerMove={moveCustomCropInteraction}
                  onPointerUp={endCustomCropInteraction}
                  onPointerCancel={endCustomCropInteraction}
                >
                  <img
                    src={cropTarget === "featured" ? imagePreview : inlineImageForCropPreview}
                    alt="Custom crop source"
                    draggable={false}
                    onLoad={(event) => setCropSourceSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
                    style={{ display: "block", width: "100%", height: "100%", objectFit: "fill", pointerEvents: "none" }}
                  />
                  <div
                    data-crop-selection="true"
                    style={{
                      position: "absolute",
                      left: `${customCropRect.x * 100}%`,
                      top: `${customCropRect.y * 100}%`,
                      width: `${customCropRect.width * 100}%`,
                      height: `${customCropRect.height * 100}%`,
                      boxSizing: "border-box",
                      border: "2px solid #fff",
                      boxShadow: "0 0 0 9999px rgba(0,0,0,.48)",
                      cursor: "move",
                      touchAction: "none",
                    }}
                  >
                    <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#fff", fontSize: 11, fontWeight: 700, textShadow: "0 1px 3px #000" }}>Move selection</span>
                    {([
                      ["nw", { left: -7, top: -7, cursor: "nwse-resize" }],
                      ["n", { left: "50%", top: -7, cursor: "ns-resize", transform: "translateX(-50%)" }],
                      ["ne", { right: -7, top: -7, cursor: "nesw-resize" }],
                      ["e", { right: -7, top: "50%", cursor: "ew-resize", transform: "translateY(-50%)" }],
                      ["se", { right: -7, bottom: -7, cursor: "nwse-resize" }],
                      ["s", { left: "50%", bottom: -7, cursor: "ns-resize", transform: "translateX(-50%)" }],
                      ["sw", { left: -7, bottom: -7, cursor: "nesw-resize" }],
                      ["w", { left: -7, top: "50%", cursor: "ew-resize", transform: "translateY(-50%)" }],
                    ] as const).map(([handle, position]) => (
                      <span
                        key={handle}
                        data-crop-handle={handle}
                        title={`Resize crop ${handle}`}
                        style={{ position: "absolute", width: 14, height: 14, borderRadius: 3, background: "#fff", border: "1px solid #71151f", zIndex: 2, ...position }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {cropMode === "custom" && (
              <p className="news-crop-hint">Drag outside the selection to draw a new crop. Drag inside to move it. Use the eight white handles to resize it, then choose Apply Crop.</p>
            )}

            <div className="news-crop-actions">
              <button
                type="button"
                className="news-draft-button"
                onClick={() => setCropOpen(false)}
                disabled={cropLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="news-review-button"
                onClick={() => void cropImage()}
                disabled={cropLoading}
              >
                <Crop size={16} />
                {cropLoading ? "Cropping..." : "Apply Crop"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
