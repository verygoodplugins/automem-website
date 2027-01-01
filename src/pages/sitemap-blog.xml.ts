import { getEmDashCollection } from 'emdash';
import type { APIContext } from 'astro';
import { getCmsSeoOverrides } from '../lib/cms-seo';

// Blog posts are rendered on request, so @astrojs/sitemap can't see them.
// EmDash has its own /sitemap-posts.xml, but it stays empty unless the
// collection's SEO setting is on, and the live blog has it off.

interface CmsPostData {
  id: string;
  slug?: string | null;
  updatedAt?: Date;
}

export async function GET(context: APIContext) {
  try {
    const { entries, error } = await getEmDashCollection('posts', { status: 'published' });
    if (error) throw error;

    const overrides = await getCmsSeoOverrides(context.locals, 'posts');
    const urls = (entries as Array<{ id: string; data: CmsPostData }>).flatMap((post) => {
      const loc = new URL(`/blog/${encodeURIComponent(post.data.slug ?? post.id)}`, context.site).href;
      const seo = overrides.get(post.data.id);
      // Leave out posts that tell search engines to skip them or look elsewhere.
      const canonical = seo?.canonical && URL.canParse(seo.canonical, loc) ? new URL(seo.canonical, loc).href : loc;
      if (seo?.noIndex || canonical !== loc) return [];
      const lastmod = post.data.updatedAt ? `<lastmod>${post.data.updatedAt.toISOString()}</lastmod>` : '';
      return [`<url><loc>${loc}</loc>${lastmod}</url>`];
    });

    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
      { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } },
    );
  } catch (error) {
    console.error('Failed to build the blog sitemap:', error);
    return new Response('Internal Server Error', { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
