function validatePositiveInteger(id: number): void {
  if (!Number.isInteger(id) || id <= 0) {
    throw new RangeError(`Expected a positive integer, got: ${id}`);
  }
}

export function intToGid(id: number): string {
  validatePositiveInteger(id);
  return `gid://gitlab/Ci::JobArtifact/${id}`;
}

export function projectIntToGid(id: number): string {
  validatePositiveInteger(id);
  return `gid://gitlab/Project/${id}`;
}
