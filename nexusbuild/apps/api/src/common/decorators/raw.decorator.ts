import { SetMetadata } from "@nestjs/common";

export const RAW_RESPONSE_KEY = "rawResponse";

/**
 * Opts a route out of the `{ success, data }` envelope applied by
 * TransformInterceptor — for handlers that return a document (HTML, CSV)
 * rather than a JSON resource.
 */
export const Raw = () => SetMetadata(RAW_RESPONSE_KEY, true);
