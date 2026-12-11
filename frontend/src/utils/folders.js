const sameId = (left, right) => String(left ?? "") === String(right ?? "");

export function buildFolderTree(folders) {
  const list = Array.isArray(folders) ? folders : [];
  const byId = new Map();
  list.forEach((folder) => {
    if (folder?.id != null) {
      byId.set(String(folder.id), { ...folder, children: [] });
    }
  });
  const roots = [];
  byId.forEach((node) => {
    const parentKey = node.parentId != null ? String(node.parentId) : null;
    if (parentKey && byId.has(parentKey) && parentKey !== String(node.id)) {
      byId.get(parentKey).children.push(node);
    } else {
      roots.push(node);
    }
  });
  const sortNodes = (nodes) => {
    nodes.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    nodes.forEach((node) => sortNodes(node.children));
  };
  sortNodes(roots);
  return roots;
}

export function flattenFolderTree(nodes, depth = 0, prefix = "") {
  const flat = [];
  (nodes || []).forEach((node) => {
    const path = prefix ? `${prefix} / ${node.name}` : node.name;
    flat.push({ ...node, depth, path });
    if (node.children?.length) {
      flat.push(...flattenFolderTree(node.children, depth + 1, path));
    }
  });
  return flat;
}

export function getFolderPath(folders, folderId) {
  if (folderId == null || folderId === "") return "My Documents (Unfiled)";
  const byId = new Map((folders || []).map((folder) => [String(folder.id), folder]));
  const parts = [];
  const visited = new Set();
  let current = byId.get(String(folderId));
  while (current && !visited.has(String(current.id))) {
    visited.add(String(current.id));
    parts.unshift(current.name);
    current = current.parentId != null ? byId.get(String(current.parentId)) : null;
  }
  return parts.length ? parts.join(" / ") : "Folder";
}

export function hasFolderAncestor(folders, candidateId, targetId) {
  return sameId(candidateId, targetId);
}
