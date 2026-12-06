// Only vite.config for the independent static build defines this flag.
export const isWeaveFox = import.meta.env.SHIKE_WEAVEFOX === true;

export function assetPath(path: string): string {
  return isWeaveFox && /^\/(?!\/)/.test(path) ? `.${path}` : path;
}

export function fullSiteUrl(view?: string): string {
  const destination = new URL('https://meal-shike.website/');
  if (view) destination.hash = view;
  return destination.href;
}
