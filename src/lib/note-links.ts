import { instagramPost } from "./instagram";

const URLS = /\bhttps?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]}]/gi;

export function extractUrls(text: string) {
  return [...text.matchAll(URLS)].map(([url]) => url);
}

export function noteLinks(primary: string | null | undefined, body: string | null | undefined) {
  const links = [primary, ...extractUrls(body ?? "")].filter((link): link is string => !!link);
  return [...new Set(links.map((link) => instagramPost(link)?.sourceUrl ?? link))];
}
