
"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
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

type ExistingNews = {
  id: string;
  title: string;
  slug: string;
  category: string;
  categoryId: string;
  summary: string;
  content: string;
  contentHtml?: string;
  tags: string[];
  tagIds: string[];
  imageUrl: string;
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

const MAX_IMAGE_SIZE = 4 * 1024 * 1024;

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
  const [slug, setSlug] = useState(existingNews?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(existingNews));
  const [categoryId, setCategoryId] = useState(existingNews?.categoryId ?? "");
  const [categoryName, setCategoryName] = useState(existingNews?.category ?? "");
  const [summary, setSummary] = useState(existingNews?.summary ?? "");
  const [content, setContent] = useState(existingNews?.content ?? "");
  const [contentHtml, setContentHtml] = useState(contentAsHtml(existingNews));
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
  const [croppedImage, setCroppedImage] = useState<File | null>(null);
  const [croppedImagePreview, setCroppedImagePreview] = useState("");
  const [cropLoading, setCropLoading] = useState(false);

  const [loading, setLoading] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const inlineImageInputRef = useRef<HTMLInputElement>(null);
  const contentEditorRef = useRef<HTMLDivElement>(null);

  // contentEditable must remain DOM-managed while the user types. Replacing
  // innerHTML on every React render resets the selection and sends the caret
  // back to the beginning of the article.
  useEffect(() => {
    const editor = contentEditorRef.current;
    if (editor) editor.innerHTML = contentAsHtml(existingNews);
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
    setCroppedImage(null);
    setCroppedImagePreview("");
    setCropZoom(1);
    setCropOpen(true);
  }

  async function cropImage() {
    if (!imagePreview || !image) return;

    setCropLoading(true);
    setError("");

    try {
      const source = new window.Image();

      await new Promise<void>((resolve, reject) => {
        source.onload = () => resolve();
        source.onerror = () => reject(new Error("Unable to load image."));
        source.src = imagePreview;
      });

      const targetWidth = 1280;
      const targetHeight = 720;
      const targetRatio = 16 / 9;

      const sourceRatio = source.width / source.height;

      let cropWidth: number;
      let cropHeight: number;

      if (sourceRatio > targetRatio) {
        cropHeight = source.height / cropZoom;
        cropWidth = cropHeight * targetRatio;
      } else {
        cropWidth = source.width / cropZoom;
        cropHeight = cropWidth / targetRatio;
      }

      const cropX = (source.width - cropWidth) / 2;
      const cropY = (source.height - cropHeight) / 2;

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
        `${image.name.replace(/\.[^.]+$/, "")}-cropped.jpg`,
        { type: "image/jpeg" }
      );

      setCroppedImage(output);
      setCroppedImagePreview(URL.createObjectURL(output));
      setCropOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Image cropping failed."
      );
    } finally {
      setCropLoading(false);
    }
  }

  function syncEditorContent() {
    const editor = contentEditorRef.current;
    if (!editor) return;
    setContentHtml(editor.innerHTML);
    setContent(editor.innerText.replace(/\u00a0/g, " ").trim());
  }

  function runEditorCommand(command: string) {
    contentEditorRef.current?.focus();
    document.execCommand(command, false);
    syncEditorContent();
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
    setTitle("");
    setSlug("");
    setSlugEdited(false);
    setCategoryId("");
    setCategoryName("");
    setSummary("");
    setContent("");
    setContentHtml("");
    setImagePreview("");
    setCroppedImagePreview("");
    if (contentEditorRef.current) contentEditorRef.current.innerHTML = "";
    setExistingImageUrl("");
    setSelectedTags([]);
    setTagSearch("");
    setImage(null);
    setCroppedImage(null);
    setCroppedImagePreview("");
    setCropOpen(false);
    setCropZoom(1);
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

    const editor = contentEditorRef.current;
    const currentContentHtml = editor?.innerHTML ?? contentHtml;
    const currentContent = editor
      ? editor.innerText.replace(/\u00a0/g, " ").trim()
      : content.trim();

    if (!title.trim() || !categoryId || !summary.trim() || !currentContent) {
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

    if (metaDescription.length > 300) {
      setError("Meta description must be 300 characters or less.");
      return;
    }

    setLoading(true);

    try {
      const formData = new FormData();

      formData.append("title", title.trim());
      formData.append("slug", slug.trim());
      formData.append("categoryId", categoryId);
      formData.append("category", categoryName);
      formData.append("summary", summary.trim());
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
          <strong>{existingNews?.reporterProfile?.name || user.name || user.email}</strong>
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

            <label className="news-field">
              <span>News Headline <b>*</b></span>
              <input
                value={title}
                onChange={(event) => {
                  const nextTitle = event.target.value;
                  setTitle(nextTitle);
                  if (!slugEdited) setSlug(makeSlug(nextTitle));
                }}
                placeholder="Enter the Hindi news headline"
                maxLength={180}
                required
              />
              <small>{title.length}/180 characters</small>
            </label>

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

            <label className="news-field">
              <span>Short Description <b>*</b></span>
              <textarea
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                placeholder="Write a short description for the news card..."
                rows={3}
                maxLength={500}
                required
              />
              <small>{summary.length}/500 characters</small>
            </label>

            <div className="news-field">
              <span>Full News Content <b>*</b></span>
              <div className="overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-amber-600 focus-within:ring-2 focus-within:ring-amber-100">
                <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 p-2">
                  <button type="button" title="Bold" aria-label="Bold" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("bold")} className="rounded-lg p-2 text-slate-700 hover:bg-amber-100"><Bold size={17} /></button>
                  <button type="button" title="Italic" aria-label="Italic" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("italic")} className="rounded-lg p-2 text-slate-700 hover:bg-amber-100"><Italic size={17} /></button>
                  <button type="button" title="Underline" aria-label="Underline" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("underline")} className="rounded-lg p-2 text-slate-700 hover:bg-amber-100"><Underline size={17} /></button>
                  <span className="mx-1 h-6 w-px bg-slate-200" />
                  <button type="button" title="Bulleted list" aria-label="Bulleted list" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("insertUnorderedList")} className="rounded-lg p-2 text-slate-700 hover:bg-amber-100"><List size={17} /></button>
                  <button type="button" title="Numbered list" aria-label="Numbered list" onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("insertOrderedList")} className="rounded-lg p-2 text-slate-700 hover:bg-amber-100"><ListOrdered size={17} /></button>
                  <button type="button" title="Add image inside article" aria-label="Add image inside article" onMouseDown={(event) => event.preventDefault()} onClick={() => inlineImageInputRef.current?.click()} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"><ImageIcon size={17} /> Insert image</button>
                  <input ref={inlineImageInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => void uploadInlineImage(event.target.files?.[0])} />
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
              <small>{content.length}/50000 characters · Select text first, then choose Bold or Underline. Use Insert image to upload a photo inside the article.</small>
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

      {cropOpen && imagePreview && (
        <div className="news-crop-overlay">
          <div className="news-crop-modal">
            <div className="news-crop-heading">
              <div>
                <strong>Crop Featured Image</strong>
                <span>Final image ratio: 16:9</span>
              </div>
              <button
                type="button"
                onClick={() => setCropOpen(false)}
                aria-label="Close cropper"
              >
                <X size={20} />
              </button>
            </div>

            <div className="news-crop-stage">
              <div className="news-crop-frame">
                <img
                  src={imagePreview}
                  alt="Image crop preview"
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    objectPosition: "center",
                    transform: `scale(${cropZoom})`,
                  }}
                />
              </div>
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

            <p className="news-crop-hint">
              The crop is centered. Adjust zoom to frame the subject inside the
              16:9 area.
            </p>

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
