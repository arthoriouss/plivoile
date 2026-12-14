// Fit the encrypted envelope inside the existing native 5 MB save limit.
export const maxWorkspaceDocument = 4_900_000;
export const maxWorkspaceVault = 5_000_000;
export function workspaceExtension(file: Pick<File, "name" | "size">) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (
    !extension ||
    !["txt", "docx", "xlsx", "pdf"].includes(extension) ||
    !file.name.includes(".") ||
    file.size < 1 ||
    file.size > maxWorkspaceDocument
  )
    throw Error("Document non pris en charge ou trop volumineux.");
  return extension;
}

export function validateWorkspacePair(original: File, copy: File) {
  if (workspaceExtension(original) !== workspaceExtension(copy))
    throw Error("Les deux documents doivent avoir la même extension.");
}
