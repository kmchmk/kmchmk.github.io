// Latest YouTube videos and Medium posts, read from their public RSS feeds.
// Next.js caches each response and refetches it at most once an hour, so new
// content shows up on the site without a redeploy. If a feed can't be reached,
// the helpers return an empty list and the page hides that section.

const REVALIDATE_SECONDS = 3600;
const YOUTUBE_CHANNEL_ID = "UCvBS1dVhEa8mSPLs8kOLj5g";
const MEDIUM_USER = "kmchmk";
// Medium post IDs to keep off the site.
const HIDDEN_MEDIUM_POSTS = new Set(["ffef9db34b5b"]);

export type Video = { id: string; title: string; published: string; href: string; thumbnail: string };
export type Post = { title: string; published: string; href: string; excerpt: string; tags: string[] };

async function fetchText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { next: { revalidate: REVALIDATE_SECONDS } });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

const decodeEntities = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const tag = (xml: string, name: string) => {
  const match = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return match ? decodeEntities(match[1]).trim() : "";
};

const blocks = (xml: string, name: string) => xml.match(new RegExp(`<${name}>[\\s\\S]*?</${name}>`, "g")) ?? [];

export async function getLatestVideos(limit = 3): Promise<Video[]> {
  const xml = await fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE_CHANNEL_ID}`);
  if (!xml) return [];
  return blocks(xml, "entry")
    .map((entry) => {
      const id = tag(entry, "yt:videoId");
      return {
        id,
        title: tag(entry, "title"),
        published: tag(entry, "published"),
        href: `https://www.youtube.com/watch?v=${id}`,
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      };
    })
    .filter((video) => video.id && video.title)
    .slice(0, limit);
}

export async function getLatestPosts(limit = 3): Promise<Post[]> {
  const xml = await fetchText(`https://medium.com/feed/@${MEDIUM_USER}`);
  if (!xml) return [];
  return blocks(xml, "item")
    .filter((item) => !HIDDEN_MEDIUM_POSTS.has(tag(item, "guid").split("/").pop() ?? ""))
    .map((item) => {
      const html = tag(item, "content:encoded");
      // Use the first real paragraph as the excerpt, skipping the repeated title.
      const paragraph = (html.match(/<p>([\s\S]*?)<\/p>/) ?? [])[1] ?? "";
      const text = decodeEntities(paragraph.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
      return {
        title: tag(item, "title"),
        published: new Date(tag(item, "pubDate")).toISOString(),
        href: tag(item, "link").split("?")[0],
        excerpt: text.length > 160 ? text.slice(0, 157).trimEnd() + "…" : text,
        tags: [...item.matchAll(/<category>([\s\S]*?)<\/category>/g)].map((m) => decodeEntities(m[1])).slice(0, 3),
      };
    })
    .filter((post) => post.title && post.href)
    .slice(0, limit);
}
