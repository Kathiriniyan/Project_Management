import { SetMetadata } from "@nestjs/common";

export const PROJECT_SCOPED_KEY = "projectScoped";
export const PROJECT_ID_PARAM_KEY = "projectIdParam";

/**
 * Marks a route as needing project-membership enforcement. `paramName`
 * defaults to "projectId" — the route/body/query key ProjectScopeGuard
 * reads to resolve which project is being touched.
 */
export const ProjectScoped = (paramName = "projectId") => (target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
  SetMetadata(PROJECT_SCOPED_KEY, true)(target, key as string, descriptor as PropertyDescriptor);
  SetMetadata(PROJECT_ID_PARAM_KEY, paramName)(target, key as string, descriptor as PropertyDescriptor);
};
