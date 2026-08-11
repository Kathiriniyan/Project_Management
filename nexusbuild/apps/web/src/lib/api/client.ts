import type { ApiErrorShape, ApiSuccessShape } from "@nexusbuild/contracts";

export class ApiError extends Error {
  code: string;
  details?: unknown;
  constructor(shape: ApiErrorShape["error"]) {
    super(shape.message);
    this.code = shape.code;
    this.details = shape.details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/bff${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
    credentials: "include",
  });
  const isJson = res.headers.get("content-type")?.includes("application/json");
  const body = isJson ? await res.json() : null;

  if (!res.ok) {
    const err = (body as ApiErrorShape)?.error ?? { code: "INTERNAL_ERROR", message: `Request failed (${res.status})` };
    throw new ApiError(err);
  }
  return ((body as ApiSuccessShape<T>)?.data ?? body) as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: "GET" }),
  post: <T>(path: string, data?: unknown) => request<T>(path, { method: "POST", body: data ? JSON.stringify(data) : undefined }),
  patch: <T>(path: string, data?: unknown) => request<T>(path, { method: "PATCH", body: data ? JSON.stringify(data) : undefined }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};
