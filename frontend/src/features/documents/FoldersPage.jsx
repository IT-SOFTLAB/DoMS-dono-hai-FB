import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Files,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Inbox,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { api } from "../../api/client";
import { buildFolderTree, flattenFolderTree, getFolderPath } from "../../utils/folders";
import { formatStorage } from "../../utils/storage";
import { Toast } from "../ui/Feedback";

const asArray = (value) => (Array.isArray(value) ? value : []);
const sameId = (left, right) => String(left ?? "") === String(right ?? "");
const FILE_TYPES = ["PDF", "DOCX", "DOC", "JPG", "JPEG", "PNG", "XLSX", "CSV", "TXT", "PPTX", "ZIP", "OTHER"];
const ALLOWED_EXTENSIONS = new Set(["pdf", "docx", "doc", "jpg", "jpeg", "png", "xlsx", "csv", "txt", "pptx", "zip"]);
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function detectFileType(file) {
  const extension = file?.name?.split(".").pop()?.toUpperCase();
  return FILE_TYPES.includes(extension) ? extension : "OTHER";
}

export default function FoldersPage({ profile, refresh, onUploaded, onOpenUpload }) {
  const [folders, setFolders] = useState([]);
  const [docs, setDocs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [selected, setSelected] = useState("ALL");
  const [expanded, setExpanded] = useState({});
  const [form, setForm] = useState({ name: "", parentId: "" });
  const [docSearch, setDocSearch] = useState("");
  const [draggedDocId, setDraggedDocId] = useState(null);
  const [dropTarget, setDropTarget] = useState(undefined);
  const [transferModal, setTransferModal] = useState(null); // { mode: "move" | "copy", doc, targetId }
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadMeta, setUploadMeta] = useState({ fileName: "", fileType: "", category: "", department: "", folderId: "" });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [busyAction, setBusyAction] = useState(false);
  const [message, setMessage] = useState("");
  const [toast, setToast] = useState("");
  const [loading, setLoading] = useState(true);

  const showToast = (text) => {
    setToast(text);
    setTimeout(() => setToast(""), 2600);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [folderPayload, documentPayload, categoryPayload, departmentPayload] = await Promise.all([
        api("/folders"),
        api("/documents"),
        api("/categories").catch(() => []),
        api("/departments").catch(() => []),
      ]);
      const nextFolders = asArray(folderPayload);
      setFolders(nextFolders);
      setDocs(asArray(documentPayload));
      setCategories(asArray(categoryPayload));
      setDepartments(asArray(departmentPayload));
      setExpanded((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const initial = {};
        nextFolders.forEach((folder) => {
          if (folder?.id != null) initial[String(folder.id)] = true;
        });
        return initial;
      });
      setMessage("");
    } catch (error) {
      setMessage(error.message || "Folders could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const tree = useMemo(() => buildFolderTree(folders), [folders]);
  const flatFolders = useMemo(() => flattenFolderTree(tree), [tree]);

  const unfiledCount = useMemo(() => docs.filter((doc) => doc?.folderId == null).length, [docs]);

  const visible = useMemo(() => {
    const term = docSearch.trim().toLowerCase();
    return docs.filter((doc) => {
      const matchesLocation =
        selected === "ALL"
          ? true
          : selected === null
            ? doc?.folderId == null
            : sameId(doc?.folderId, selected);
      if (!matchesLocation) return false;
      if (!term) return true;
      return `${doc.fileName || ""} ${doc.documentCode || ""} ${doc.category || ""} ${doc.department || ""}`
        .toLowerCase()
        .includes(term);
    });
  }, [docs, selected, docSearch]);

  const selectedFolder = typeof selected === "number" || (typeof selected === "string" && selected !== "ALL")
    ? folders.find((folder) => sameId(folder?.id, selected))
    : null;

  const childFolders = useMemo(() => {
    if (!selectedFolder) return [];
    return folders.filter((folder) => sameId(folder.parentId, selectedFolder.id));
  }, [folders, selectedFolder]);

  const toggleExpand = (folderId) => {
    const key = String(folderId);
    setExpanded((current) => ({ ...current, [key]: !current[key] }));
  };

  const setAllExpanded = (open) => {
    const next = {};
    folders.forEach((folder) => {
      if (folder?.id != null) next[String(folder.id)] = open;
    });
    setExpanded(next);
  };

  async function create(event) {
    event.preventDefault();
    try {
      const created = await api("/folders", {
        method: "POST",
        body: JSON.stringify({ name: form.name.trim(), parentId: form.parentId || null }),
      });
      if (form.parentId) {
        setExpanded((current) => ({ ...current, [String(form.parentId)]: true }));
      }
      setForm({ name: "", parentId: "" });
      await load();
      if (created?.id) setSelected(created.id);
      showToast(`Folder "${created?.name || form.name.trim()}" created`);
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function moveDoc(docId, targetFolderId) {
    if (!docId) return;
    const doc = docs.find((item) => sameId(item.id, docId));
    if (doc && sameId(doc.folderId ?? "", targetFolderId ?? "")) return;
    setBusyAction(true);
    try {
      const query = targetFolderId != null && targetFolderId !== "" ? `?folderId=${encodeURIComponent(targetFolderId)}` : "";
      await api(`/documents/${docId}/folder${query}`, { method: "PUT" });
      if (targetFolderId != null && targetFolderId !== "") {
        setExpanded((current) => ({ ...current, [String(targetFolderId)]: true }));
      }
      await load();
      await refresh?.();
      showToast(`Moved to ${targetFolderId ? getFolderPath(folders, targetFolderId) : "My Documents (Unfiled)"}`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function copyDoc(docId, targetFolderId) {
    if (!docId) return;
    setBusyAction(true);
    try {
      const query = targetFolderId != null && targetFolderId !== "" ? `?folderId=${encodeURIComponent(targetFolderId)}` : "";
      await api(`/documents/${docId}/copy${query}`, { method: "POST" });
      if (targetFolderId != null && targetFolderId !== "") {
        setExpanded((current) => ({ ...current, [String(targetFolderId)]: true }));
      }
      await load();
      await refresh?.();
      showToast(`Copied to ${targetFolderId ? getFolderPath(folders, targetFolderId) : "My Documents (Unfiled)"}`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function deleteDoc(doc) {
    if (!window.confirm(`Move “${doc.fileName || "this document"}” to the recycle bin?`)) return;
    setBusyAction(true);
    try {
      await api(`/documents/${doc.id}`, { method: "DELETE" });
      await load();
      await refresh?.();
      showToast(`Moved "${doc.fileName}" to recycle bin`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function removeFolder(id, event) {
    event.stopPropagation();
    if (!window.confirm("Delete this empty folder?")) return;
    try {
      await api(`/folders/${id}`, { method: "DELETE" });
      if (sameId(selected, id)) setSelected("ALL");
      await load();
      showToast("Folder deleted");
    } catch (error) {
      setMessage(error.message);
    }
  }

  function openDirectUpload() {
    setUploadFile(null);
    setUploadError("");
    setUploadMeta({
      fileName: "",
      fileType: "",
      category: categories[0]?.name || "",
      department: departments[0]?.name || "",
      folderId: selectedFolder ? String(selectedFolder.id) : "",
    });
    setUploadModalOpen(true);
  }

  function selectDirectFile(file) {
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      setUploadError("Unsupported file type. Choose PDF, DOC/DOCX, JPG/PNG, XLSX, CSV, TXT, PPTX, or ZIP.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError("This file is larger than 20 MB.");
      return;
    }
    if (profile?.quota && file.size > profile.quota.remainingBytes) {
      setUploadError(`Not enough remaining storage (${formatStorage(profile.quota.remainingBytes)} left).`);
      return;
    }
    setUploadError("");
    setUploadFile(file);
    setUploadMeta((current) => ({
      ...current,
      fileName: file.name,
      fileType: detectFileType(file),
    }));
  }

  async function submitDirectUpload(event) {
    event.preventDefault();
    if (!uploadFile || uploading) return;
    setUploading(true);
    setUploadError("");
    const payload = new FormData();
    payload.append("file", uploadFile);
    payload.append("fileName", uploadMeta.fileName.trim() || uploadFile.name);
    payload.append("fileType", uploadMeta.fileType || detectFileType(uploadFile));
    payload.append("category", uploadMeta.category);
    payload.append("department", uploadMeta.department);
    if (uploadMeta.folderId) payload.append("folderId", uploadMeta.folderId);

    try {
      const uploaded = await api("/documents/upload", { method: "POST", body: payload });
      onUploaded?.(uploaded, uploadFile.size);
      setUploadModalOpen(false);
      if (uploadMeta.folderId) {
        setExpanded((current) => ({ ...current, [String(uploadMeta.folderId)]: true }));
        setSelected(Number(uploadMeta.folderId));
      }
      await load();
      await refresh?.();
      showToast(`Uploaded "${uploaded.fileName}"`);
    } catch (error) {
      setUploadError(error.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  const handleDragStart = (doc, event) => {
    setDraggedDocId(doc.id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(doc.id));
  };

  const handleDragEnd = () => {
    setDraggedDocId(null);
    setDropTarget(undefined);
  };

  const handleDropOnTarget = async (targetFolderId, event) => {
    event.preventDefault();
    event.stopPropagation();
    const idFromTransfer = event.dataTransfer.getData("text/plain");
    const docId = draggedDocId || idFromTransfer;
    setDraggedDocId(null);
    setDropTarget(undefined);
    if (docId) {
      await moveDoc(docId, targetFolderId);
    }
  };

  const renderTreeNodes = (nodes, depth = 0) =>
    nodes.map((node) => {
      const hasChildren = node.children && node.children.length > 0;
      const isExpanded = Boolean(expanded[String(node.id)]);
      const isSelected = selected !== "ALL" && selected !== null && sameId(selected, node.id);
      const isDropping = dropTarget !== undefined && sameId(dropTarget, node.id);
      return (
        <div className="tree-branch" key={node.id}>
          <div
            className={`tree-node ${isSelected ? "active" : ""} ${isDropping ? "drop-target" : ""}`}
            style={{ "--depth": depth }}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              if (!sameId(dropTarget, node.id)) setDropTarget(node.id);
            }}
            onDragLeave={() => {
              if (sameId(dropTarget, node.id)) setDropTarget(undefined);
            }}
            onDrop={(event) => handleDropOnTarget(node.id, event)}
          >
            <button
              type="button"
              className={`tree-chevron ${hasChildren ? "" : "leaf"}`}
              aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
              onClick={(event) => {
                event.stopPropagation();
                if (hasChildren) toggleExpand(node.id);
              }}
              tabIndex={hasChildren ? 0 : -1}
            >
              {hasChildren ? (isExpanded ? <ChevronDown /> : <ChevronRight />) : <span className="tree-dot" />}
            </button>
            <button
              type="button"
              className={`tree-select ${isSelected ? "active" : ""}`}
              onClick={() => setSelected(node.id)}
            >
              {isExpanded && hasChildren ? <FolderOpen /> : <Folder />}
              <span className="tree-name">{node.name || "Untitled folder"}</span>
              <span className="tree-count">{node.documentCount ?? 0}</span>
            </button>
            <button
              type="button"
              className="tree-delete"
              title="Delete empty folder"
              aria-label={`Delete ${node.name}`}
              onClick={(event) => removeFolder(node.id, event)}
            >
              <Trash2 />
            </button>
          </div>
          {hasChildren && isExpanded && (
            <div className="tree-children" style={{ "--depth": depth + 1 }}>
              {renderTreeNodes(node.children, depth + 1)}
            </div>
          )}
        </div>
      );
    });

  const headingTitle =
    selected === "ALL"
      ? "All Documents"
      : selected === null
        ? "My Documents (Unfiled)"
        : selectedFolder?.name || "Folder";

  const headingBreadcrumb =
    selected === "ALL"
      ? "WORKSPACE OVERVIEW"
      : selected === null
        ? "UNFILED DOCUMENTS"
        : getFolderPath(folders, selectedFolder?.id);

  return (
    <div className="folder-workspace">
      <div className="folder-page-heading">
        <div>
          <span className="folder-kicker">DOCUMENT LIBRARY</span>
          <h3>Folders &amp; Organizer</h3>
          <p>Browse folders in hierarchy, drag documents onto any folder, or upload directly into a folder.</p>
        </div>
        <div className="folder-heading-actions">
          <span className="folder-total">
            <Folder /> {folders.length} folders · {docs.length} docs
          </span>
          <button type="button" className="primary folder-upload-btn" onClick={openDirectUpload}>
            <UploadCloud /> {selectedFolder ? `Upload to ${selectedFolder.name}` : "Direct upload"}
          </button>
        </div>
      </div>

      <div className="folder-layout">
        <aside className="folder-panel">
          <div className="folder-panel-head">
            <h3><Folder /> Explorer</h3>
            {folders.length > 0 && (
              <div className="tree-controls">
                <button type="button" title="Expand all folders" aria-label="Expand all folders" onClick={() => setAllExpanded(true)}>
                  <ChevronsUpDown />
                </button>
                <button type="button" title="Collapse all folders" aria-label="Collapse all folders" onClick={() => setAllExpanded(false)}>
                  <ChevronsDownUp />
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className={`library-root-btn ${selected === "ALL" ? "active" : ""}`}
            onClick={() => setSelected("ALL")}
          >
            <Files /> All Documents <span>{docs.length}</span>
          </button>

          <button
            type="button"
            className={`library-unfiled-btn ${selected === null ? "active" : ""} ${dropTarget === null ? "drop-target" : ""}`}
            onClick={() => setSelected(null)}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              if (dropTarget !== null) setDropTarget(null);
            }}
            onDragLeave={() => {
              if (dropTarget === null) setDropTarget(undefined);
            }}
            onDrop={(event) => handleDropOnTarget(null, event)}
          >
            <Inbox /> Unfiled Documents <span>{unfiledCount}</span>
          </button>

          <div className="tree-section-label">FOLDER HIERARCHY</div>
          <div className="folder-tree" role="tree" aria-label="Folder hierarchy">
            {tree.length ? renderTreeNodes(tree) : <p className="tree-empty-hint">Create a folder below to start organizing.</p>}
          </div>

          <form onSubmit={create}>
            <input
              required
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="New folder name"
            />
            <select value={form.parentId} onChange={(event) => setForm({ ...form, parentId: event.target.value })}>
              <option value="">Top level folder</option>
              {flatFolders.map((folder) => (
                <option value={folder.id} key={folder.id}>
                  Inside {folder.path}
                </option>
              ))}
            </select>
            <button className="primary">
              <FolderPlus /> Create folder
            </button>
          </form>
        </aside>

        <section>
          <div className="folder-title">
            <div>
              <span className="folder-kicker">{headingBreadcrumb}</span>
              <h3>{headingTitle}</h3>
              <p>
                {visible.length} document{visible.length === 1 ? "" : "s"} · Drag any card onto a folder on the left or use the action icons
              </p>
            </div>
            <div className="folder-title-tools">
              <input
                type="search"
                className="folder-search-input"
                placeholder="Filter documents…"
                value={docSearch}
                onChange={(event) => setDocSearch(event.target.value)}
              />
              {onOpenUpload && (
                <button
                  type="button"
                  className="secondary-button"
                  title="Open full upload page with this folder selected"
                  onClick={() => onOpenUpload(selectedFolder ? selectedFolder.id : "")}
                >
                  <UploadCloud /> Full upload
                </button>
              )}
            </div>
          </div>

          {childFolders.length > 0 && (
            <div className="subfolder-chips">
              {childFolders.map((sub) => (
                <button
                  type="button"
                  key={sub.id}
                  className="subfolder-chip"
                  onClick={() => {
                    setExpanded((current) => ({ ...current, [String(selectedFolder.id)]: true }));
                    setSelected(sub.id);
                  }}
                >
                  <Folder /> {sub.name} <span>{sub.documentCount ?? 0}</span>
                </button>
              ))}
            </div>
          )}

          {message && (
            <div className="error page-message">
              <span>{message}</span>
              <button type="button" onClick={load}>
                <RefreshCw /> Retry
              </button>
            </div>
          )}

          <div className="folder-docs">
            {visible.map((doc) => (
              <article
                key={doc.id}
                draggable
                className={sameId(draggedDocId, doc.id) ? "dragging-doc" : ""}
                onDragStart={(event) => handleDragStart(doc, event)}
                onDragEnd={handleDragEnd}
              >
                <span className="drag-handle" title="Drag onto a folder">
                  <GripVertical />
                </span>
                <div className="file-icon">{doc.fileType || "FILE"}</div>
                <div className="folder-doc-body">
                  <b>{doc.fileName || "Untitled document"}</b>
                  <div className="folder-doc-meta">
                    <span className="folder-location-pill">
                      <Folder /> {doc.folderId ? getFolderPath(folders, doc.folderId) : "Unfiled"}
                    </span>
                    {doc.fileSize != null && <small>{formatStorage(doc.fileSize)}</small>}
                    {doc.category && <small>{doc.category}</small>}
                  </div>
                  {doc.documentCode && (
                    <code
                      className="document-code"
                      title="Click to copy document code"
                      onClick={() => {
                        navigator.clipboard?.writeText(doc.documentCode);
                        showToast("Document code copied");
                      }}
                    >
                      {doc.documentCode}
                    </code>
                  )}
                </div>
                <div className="folder-doc-actions">
                  <button
                    type="button"
                    disabled={busyAction}
                    title="Move to folder"
                    aria-label={`Move ${doc.fileName || "document"} to folder`}
                    onClick={() =>
                      setTransferModal({
                        mode: "move",
                        doc,
                        targetId: doc.folderId != null ? String(doc.folderId) : "",
                      })
                    }
                  >
                    <FolderInput />
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    title="Copy to folder"
                    aria-label={`Copy ${doc.fileName || "document"} to folder`}
                    onClick={() =>
                      setTransferModal({
                        mode: "copy",
                        doc,
                        targetId: doc.folderId != null ? String(doc.folderId) : "",
                      })
                    }
                  >
                    <Copy />
                  </button>
                  <button
                    type="button"
                    className="delete-doc"
                    disabled={busyAction}
                    title="Delete document"
                    aria-label={`Move ${doc.fileName || "document"} to recycle bin`}
                    onClick={() => deleteDoc(doc)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </article>
            ))}

            {!loading && !visible.length && (
              <div className="empty">
                <Folder />
                <p>
                  {selected === null
                    ? "All documents are organized into folders."
                    : selected === "ALL"
                      ? "No documents uploaded yet."
                      : "This folder is ready for its first document."}
                </p>
                <span>Upload directly into this location or drag a document here.</span>
              </div>
            )}
            {loading && (
              <div className="page-loading">
                <RefreshCw /> Loading folders…
              </div>
            )}
          </div>
        </section>
      </div>

      {transferModal && (
        <div className="modal" onMouseDown={() => !busyAction && setTransferModal(null)}>
          <div onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="close" aria-label="Close dialog" onClick={() => setTransferModal(null)}>
              <X />
            </button>
            <h3>{transferModal.mode === "copy" ? "Copy document to folder" : "Move document to folder"}</h3>
            <p className="form-intro">
              {transferModal.mode === "copy" ? "Create a copy of" : "Select destination for"}{" "}
              <strong>{transferModal.doc.fileName}</strong>.
            </p>
            <form
              className="form"
              onSubmit={async (event) => {
                event.preventDefault();
                const target = transferModal.targetId ? Number(transferModal.targetId) : null;
                if (transferModal.mode === "copy") await copyDoc(transferModal.doc.id, target);
                else await moveDoc(transferModal.doc.id, target);
                setTransferModal(null);
              }}
            >
              <label>
                Destination folder
                <select
                  value={transferModal.targetId}
                  onChange={(event) => setTransferModal({ ...transferModal, targetId: event.target.value })}
                >
                  <option value="">My Documents (Unfiled)</option>
                  {flatFolders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {"\u00A0\u00A0".repeat(folder.depth)}
                      {folder.depth ? "└ " : ""}
                      {folder.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="create-user-actions">
                <button type="button" className="secondary-button" onClick={() => setTransferModal(null)}>
                  Cancel
                </button>
                <button className="primary" disabled={busyAction}>
                  {transferModal.mode === "copy" ? <Copy /> : <FolderInput />}
                  {transferModal.mode === "copy" ? "Copy document" : "Move document"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {uploadModalOpen && (
        <div className="modal" onMouseDown={() => !uploading && setUploadModalOpen(false)}>
          <div onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="close" aria-label="Close upload dialog" onClick={() => !uploading && setUploadModalOpen(false)}>
              <X />
            </button>
            <h3>Direct upload to folder</h3>
            <p className="form-intro">Upload a document directly into your folder structure.</p>
            <form className="form" onSubmit={submitDirectUpload}>
              <label>
                Choose file (max 20 MB)
                <input
                  type="file"
                  required={!uploadFile}
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.xlsx,.csv,.txt,.pptx,.zip"
                  onChange={(event) => selectDirectFile(event.target.files[0])}
                />
                {uploadFile && <small>{uploadFile.name} · {formatStorage(uploadFile.size)}</small>}
              </label>
              <label>
                Document name
                <input
                  required
                  value={uploadMeta.fileName}
                  onChange={(event) => setUploadMeta({ ...uploadMeta, fileName: event.target.value })}
                />
              </label>
              <label>
                Destination folder
                <select
                  value={uploadMeta.folderId}
                  onChange={(event) => setUploadMeta({ ...uploadMeta, folderId: event.target.value })}
                >
                  <option value="">My Documents (Unfiled)</option>
                  {flatFolders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {"\u00A0\u00A0".repeat(folder.depth)}
                      {folder.depth ? "└ " : ""}
                      {folder.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Category
                <select
                  required
                  value={uploadMeta.category}
                  onChange={(event) => setUploadMeta({ ...uploadMeta, category: event.target.value })}
                >
                  <option value="">Select category</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Department
                <select
                  required
                  value={uploadMeta.department}
                  onChange={(event) => setUploadMeta({ ...uploadMeta, department: event.target.value })}
                >
                  <option value="">Select department</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.name}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              </label>
              {uploadError && <div className="error">{uploadError}</div>}
              <div className="create-user-actions">
                <button type="button" className="secondary-button" disabled={uploading} onClick={() => setUploadModalOpen(false)}>
                  Cancel
                </button>
                <button className="primary" disabled={uploading || !uploadFile}>
                  <UploadCloud /> {uploading ? "Uploading…" : "Upload document"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <Toast message={toast} onClose={() => setToast("")} />
    </div>
  );
}
