import { fullSiteUrl } from '@/lib/site-runtime';

// The shared app uses hash navigation for local views. This covers the
// Next router's push method used by the membership checkout component.
const router = {
  push(href: string) {
    // Root routes do not exist in this export; hash and relative links stay local.
    const destination = /^\/(?![\\/])/.test(href) ? new URL(href, fullSiteUrl()).href : href;
    window.location.assign(destination);
  },
};

export function useRouter() {
  return router;
}
