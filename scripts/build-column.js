'use strict';

// コラム（/column/ 配下）の自動生成スクリプト。
// website/column/column-data.json をもとに、各ページのマーカーの間を書き換える。
// ページの種類は <body data-column-page="..."> で判定する：
//   top / category:{slug} / author:{slug} / article:{slug}
// 使い方：node scripts/build-column.js

const fs = require('fs');
const path = require('path');

const WEBSITE_DIR = path.join(__dirname, '..', 'website');
const COLUMN_DIR = path.join(WEBSITE_DIR, 'column');
const DATA_PATH = path.join(COLUMN_DIR, 'column-data.json');

const SITE_URL = 'https://ai-monban.com';
const SITE_NAME = 'AI MONBAN';
const DOWNLOAD_URL = '/download/';
const BANNER = {
  src: '/images/column/column_bnr_download.png',
  width: 285,
  height: 292,
  alt: '3分でわかる！AI MONBAN サービス資料。AIの統制と活用をひとつにする。資料ダウンロード',
};

// build-news.js と同じ内容（トップページ以外の全ページで実体として複製する）
const ORGANIZATION_AND_WEBSITE = [
  {
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: '株式会社DataSign （DataSign Inc.）',
    url: `${SITE_URL}/`,
    description: 'AIガバナンス基盤『AI MONBAN』をはじめ、同意管理プラットフォーム『webtru』、パーソナルデータ保護アプリ『Bunsin』など、AIとデータの主権を支えるプロダクトを開発・提供。個人・企業・組織・国家、すべての主体が自らの意思で安心してAIとデータを活用できる社会の実現を目指しています。',
    logo: {
      '@type': 'ImageObject',
      url: `${SITE_URL}/images/ai-monban-logo.png`,
    },
    sameAs: ['https://x.com/DataSignInc'],
    founder: { '@type': 'Person', name: '太田祐一' },
  },
  {
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: 'AI MONBAN',
    url: `${SITE_URL}/`,
    inLanguage: 'ja',
    publisher: { '@id': `${SITE_URL}/#organization` },
  },
];

// ---------- helpers ----------

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(isoDate) {
  return isoDate.replace(/-/g, '.');
}

// 画面に出す日付：更新日（updated）。空のときだけ公開日（published）
const shownDate = (a) => a.updated || a.published;
// JSON-LD に出すときだけ、日本時間の 0 時の日時にする（データは YYYY-MM-DD のまま持つ）
const jsonLdDate = (isoDate) => `${isoDate}T00:00:00+09:00`;
const renderDate = (a) => `<time class="column__date" datetime="${shownDate(a)}">${formatDate(shownDate(a))}</time>`;

function indent(text, spaces) {
  const pad = ' '.repeat(spaces);
  return text.split('\n').map((line) => (line ? pad + line : line)).join('\n');
}

// すべての START〜END の組の中身を置き換える（同じマーカーが複数あってもよい）
function replaceMarkers(html, name, inner, filePath) {
  const start = `<!-- ${name}_START -->`;
  const end = `<!-- ${name}_END -->`;
  if (!html.includes(start)) return html;
  const re = new RegExp(`${start}[\\s\\S]*?${end}`, 'g');
  const out = html.replace(re, `${start}${inner}${end}`);
  if (!out.includes(end)) throw new Error(`${filePath}: ${end} not found`);
  return out;
}

const ICON_PERSON = '<svg class="column__icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="10" r="3.2" /><path d="M6.2 18.6c1.3-2.3 3.4-3.6 5.8-3.6s4.5 1.3 5.8 3.6" /></svg>';
const ICON_LIST = '<svg class="column__icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="9" y1="6" x2="20" y2="6" /><line x1="9" y1="12" x2="20" y2="12" /><line x1="9" y1="18" x2="20" y2="18" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></svg>';
const ICON_UP = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 14 12 9 17 14" /></svg>';
const ICON_BOOKMARK = '<svg class="column__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18l-7-4.5L5 21z" fill="currentColor" /><path d="M8.5 10.5l2.3 2.3 4.7-4.7" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>';
const ICON_HOME = '<svg class="column__breadcrumb-home" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 3 2.5 11h2.8v9.5h5.2v-6h3v6h5.2V11h2.8z" /></svg>';

// ---------- data ----------

function loadData() {
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const categories = new Map(data.categories.map((c) => [c.slug, c]));
  const people = new Map(data.people.map((p) => [p.id, p]));
  const peopleBySlug = new Map(data.people.map((p) => [p.slug, p]));
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  for (const a of data.articles) {
    if (!isDate(a.published)) throw new Error(`published は YYYY-MM-DD で書く: ${a.slug}`);
    if (a.updated && !isDate(a.updated)) throw new Error(`updated は YYYY-MM-DD か空にする: ${a.slug}`);
    if (a.updated && a.updated < a.published) throw new Error(`updated が published より前: ${a.slug}`);
  }
  // 並び順：更新日（空なら公開日）の新しい順。同じ日なら公開日の新しい順
  const articles = [...data.articles].sort((a, b) =>
    shownDate(b).localeCompare(shownDate(a)) || b.published.localeCompare(a.published));
  for (const a of articles) {
    if (/-(category|author)$/.test(a.slug)) {
      throw new Error(`記事のslugは -category / -author で終わらせない: ${a.slug}`);
    }
    if (!categories.has(a.category)) throw new Error(`unknown category: ${a.category} (${a.slug})`);
    if (!people.has(a.author)) throw new Error(`unknown author: ${a.author} (${a.slug})`);
    if (!people.has(a.supervisor)) throw new Error(`unknown supervisor: ${a.supervisor} (${a.slug})`);
  }
  return { data, categories, people, peopleBySlug, articles };
}

const articleUrl = (a) => `/column/${a.slug}/`;
const categoryUrl = (c) => `/column/${c.slug}/`;
const personUrl = (p) => `/column/${p.slug}/`;
const personId = (p) => `${SITE_URL}${personUrl(p)}#person`;

// 人物の小さな写真（column-data.json の people[].icon）。写真がない人は線画のアイコン
const personIcon = (p, lazy = true) => (p.icon
  ? `<img class="column__person-photo" src="${p.icon}" alt="" width="${p.iconWidth}" height="${p.iconHeight}"${lazy ? ' loading="lazy"' : ''} />`
  : ICON_PERSON);

// ---------- shared parts ----------

// カードの中に <a> を入れ子にしないため、カード全体はタイトルのリンク（::after で全面に広げる）で押せるようにし、
// 監修者の行だけを別のリンクとして手前に出す。監修者ページの一覧では自分へのリンクになるのでリンクにしない
function renderCard(ctx, a, headingTag, lazy, linkPerson = true) {
  const c = ctx.categories.get(a.category);
  const sup = ctx.people.get(a.supervisor);
  const person = `${personIcon(sup)}<span class="column__person-text"><span class="column__person-name">${esc(sup.name)}</span>（${esc(sup.shortTitle)}）</span>`;
  const personHtml = linkPerson
    ? `<a href="${personUrl(sup)}" class="column__person column__person--link">${person}</a>`
    : `<span class="column__person">${person}</span>`;
  return `<li class="column__card-item">
  <div class="column__card">
    <span class="column__card-thumb"><img src="${a.thumbnail}" alt="" width="${a.thumbnailWidth}" height="${a.thumbnailHeight}"${lazy ? ' loading="lazy"' : ''} /></span>
    <span class="column__card-meta">
      <span class="column__tag">${esc(c.name)}</span>
      ${renderDate(a)}
    </span>
    <${headingTag} class="column__card-title"><a href="${articleUrl(a)}" class="column__card-link">${esc(a.title)}</a></${headingTag}>
    ${personHtml}
  </div>
</li>`;
}

// personPage：監修者ページで使うときの、その人の id（その人の行はリンクにしない）
function renderCardList(ctx, items, headingTag, modifier, personPage = null) {
  const cls = modifier ? `column__cards column__cards--${modifier}` : 'column__cards';
  const lis = items.map((a, i) => renderCard(ctx, a, headingTag, i > 0 || modifier !== 'featured', a.supervisor !== personPage)).join('\n');
  return `\n<ul class="${cls}">\n${lis}\n</ul>\n`;
}

function renderSidebar(ctx) {
  const usedCategories = [...ctx.categories.values()].filter((c) => ctx.articles.some((a) => a.category === c.slug));
  const recommended = ctx.articles.filter((a) => a.recommended);
  const banner = (lazy) => `<a href="${DOWNLOAD_URL}" class="column__bnr"><img src="${BANNER.src}" alt="${esc(BANNER.alt)}" width="${BANNER.width}" height="${BANNER.height}"${lazy ? ' loading="lazy"' : ''} /></a>`;

  const categoryBox = usedCategories.length ? `
    <section class="column__side-box">
      <h2 class="column__side-title">カテゴリ</h2>
      <ul class="column__tags">
${usedCategories.map((c) => `        <li><a href="${categoryUrl(c)}" class="column__tag column__tag--link">${esc(c.name)}</a></li>`).join('\n')}
      </ul>
    </section>` : '';

  const recommendedBox = recommended.length ? `
    <section class="column__side-box">
      <h2 class="column__side-title">おすすめ記事</h2>
      <ul class="column__side-list">
${recommended.map((a) => `        <li><a href="${articleUrl(a)}">${esc(a.title)}</a></li>`).join('\n')}
      </ul>
    </section>` : '';

  return `
<aside class="column__sidebar" aria-label="サイドバー">
  <div class="column__sidebar-inner" id="columnSidebar">
    ${banner(false)}${categoryBox}${recommendedBox}
    ${banner(true)}
    <a href="#top" class="column__pagetop">ページトップに戻る<span class="column__pagetop-icon">${ICON_UP}</span></a>
  </div>
</aside>
`;
}

function renderBottomCta() {
  return `
<section class="column__bottom-cta" aria-label="AI MONBANのご案内">
  <div class="column__bottom-cta-image"><img src="/images/column/column_cta_pc.png" alt="" width="472" height="266" loading="lazy" /></div>
  <div class="column__bottom-cta-body">
    <p class="column__bottom-cta-lead">AIの統制と活用を一つにするなら、</p>
    <p class="column__bottom-cta-title">AIゲートウェイ<span class="column__nowrap">「AI MONBAN」</span></p>
    <p class="column__bottom-cta-text">サービスの詳細は資料でご確認いただけます。<br />自社での導入についても、お気軽にご相談ください。</p>
    <div class="column__bottom-cta-buttons">
      <a href="${DOWNLOAD_URL}" class="btn btn--ghost btn--ghost-primary">サービス資料請求</a>
      <a href="/#contact" class="btn btn--primary">無料で相談する</a>
    </div>
  </div>
</section>
`;
}

function renderInlineCta() {
  return `
<aside class="column__cta" aria-label="サービス資料のご案内">
  <div class="column__cta-image"><img src="/images/AI-MONBAN-doc-image.png" alt="AI MONBAN 製品資料" width="1280" height="720" loading="lazy" /></div>
  <div class="column__cta-body">
    <p class="column__cta-title">AIの統制と活用を、ひとつの門で。</p>
    <p class="column__cta-text">MCPが抱えるリスクと、AIの統制と活用をひとつにするAIゲートウェイ『AI MONBAN』の機能を紹介します。</p>
    <a href="${DOWNLOAD_URL}" class="column__cta-button">無料ダウンロード</a>
  </div>
</aside>
`;
}

function renderBreadcrumbHtml(items) {
  const lis = items.map((item, i) => {
    const isLast = i === items.length - 1;
    const home = i === 0 ? ICON_HOME : '';
    const inner = isLast
      ? `<span class="column__breadcrumb-current" aria-current="page">${esc(item.name)}</span>`
      : `<a href="${item.path}" class="column__breadcrumb-link">${home}${esc(item.name)}</a>`;
    return `      <li class="column__breadcrumb-item">${inner}</li>`;
  }).join('\n');
  return `
<nav aria-label="パンくずリスト" class="column__breadcrumb">
  <div class="container">
    <ol class="column__breadcrumb-list">
${lis}
    </ol>
  </div>
</nav>
`;
}

function breadcrumbSchema(pageUrl, items) {
  return {
    '@type': 'BreadcrumbList',
    '@id': `${pageUrl}#breadcrumb`,
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  };
}

function personSchema(p) {
  return {
    '@type': 'Person',
    '@id': personId(p),
    name: p.name,
    url: `${SITE_URL}${personUrl(p)}`,
    image: `${SITE_URL}${p.image}`,
    jobTitle: p.jobTitle,
    worksFor: { '@id': `${SITE_URL}/#organization` },
  };
}

function renderHead(page) {
  const graph = { '@context': 'https://schema.org', '@graph': [...ORGANIZATION_AND_WEBSITE, ...page.schema] };
  const json = indent(JSON.stringify(graph, null, 2), 2);
  const url = `${SITE_URL}${page.path}`;
  const image = page.image || { url: `${SITE_URL}/images/ogp.png`, width: 1200, height: 630, alt: 'AI MONBAN' };
  return `
  <title>${esc(page.title)}</title>
  <meta name="description" content="${esc(page.description)}" />
  <link rel="canonical" href="${url}" />
  <!-- Open Graph -->
  <meta property="og:type" content="${page.ogType}" />
  <meta property="og:site_name" content="${SITE_NAME}" />
  <meta property="og:title" content="${esc(page.title)}" />
  <meta property="og:description" content="${esc(page.description)}" />
  <meta property="og:url" content="${url}" />
  <meta property="og:image" content="${image.url}" />
  <meta property="og:image:width" content="${image.width}" />
  <meta property="og:image:height" content="${image.height}" />
  <meta property="og:image:alt" content="${esc(image.alt)}" />
  <meta property="og:locale" content="ja_JP" />
  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(page.title)}" />
  <meta name="twitter:description" content="${esc(page.description)}" />
  <meta name="twitter:image" content="${image.url}" />
  <script type="application/ld+json">
${json}
  </script>
  `;
}

// ---------- pages ----------

const TOP_CRUMB = { name: 'AI MONBAN', path: '/' };
const COLUMN_CRUMB = { name: 'コラム', path: '/column/' };

function buildTop(ctx, html, filePath) {
  const path_ = '/column/';
  const pageUrl = `${SITE_URL}${path_}`;
  const crumbs = [TOP_CRUMB, { name: 'コラム', path: path_ }];
  const { top, settings } = ctx.data;

  const featured = ctx.articles.filter((a) => a.recommended);
  const showFeatured = ctx.articles.length >= settings.featuredMinArticles && featured.length > 0;
  const featuredHtml = showFeatured ? `
<section class="column__section column__section--featured" aria-labelledby="column-featured-title">
  <h2 class="column__heading" id="column-featured-title">おすすめ記事</h2>${renderCardList(ctx, featured, 'h3', 'featured')}</section>
` : '';

  html = replaceMarkers(html, 'COLUMN_HEAD', renderHead({
    path: path_, title: top.title, description: top.description, ogType: 'website',
    schema: [
      {
        '@type': 'CollectionPage', '@id': `${pageUrl}#webpage`, url: pageUrl, name: 'AI MONBANコラム',
        description: top.description, inLanguage: 'ja', isPartOf: { '@id': `${SITE_URL}/#website` },
        breadcrumb: { '@id': `${pageUrl}#breadcrumb` },
      },
      breadcrumbSchema(pageUrl, crumbs),
    ],
  }), filePath);
  html = replaceMarkers(html, 'COLUMN_BREADCRUMB', renderBreadcrumbHtml(crumbs), filePath);
  html = replaceMarkers(html, 'COLUMN_FEATURED', featuredHtml, filePath);
  html = replaceMarkers(html, 'COLUMN_LIST', renderCardList(ctx, ctx.articles, 'h3', 'grid'), filePath);
  return html;
}

function buildCategory(ctx, html, filePath, slug) {
  const c = ctx.categories.get(slug);
  if (!c) throw new Error(`${filePath}: unknown category ${slug}`);
  const path_ = categoryUrl(c);
  const pageUrl = `${SITE_URL}${path_}`;
  const crumbs = [TOP_CRUMB, COLUMN_CRUMB, { name: c.name, path: path_ }];
  const items = ctx.articles.filter((a) => a.category === slug);

  html = replaceMarkers(html, 'COLUMN_HEAD', renderHead({
    path: path_, title: c.title, description: c.description, ogType: 'website',
    schema: [
      {
        '@type': 'CollectionPage', '@id': `${pageUrl}#webpage`, url: pageUrl, name: c.name,
        description: c.description, inLanguage: 'ja', isPartOf: { '@id': `${SITE_URL}/#website` },
        breadcrumb: { '@id': `${pageUrl}#breadcrumb` },
      },
      breadcrumbSchema(pageUrl, crumbs),
    ],
  }), filePath);
  html = replaceMarkers(html, 'COLUMN_BREADCRUMB', renderBreadcrumbHtml(crumbs), filePath);
  html = replaceMarkers(html, 'COLUMN_INTRO', `
<header class="column__intro">
  <h1 class="column__intro-title">${esc(c.name)}</h1>
  <p class="column__intro-text">${c.lead.map(esc).join('<br class="pc-br" />')}</p>
</header>
`, filePath);
  html = replaceMarkers(html, 'COLUMN_LIST', `
<section class="column__section" aria-labelledby="column-list-title">
  <h2 class="column__heading column__heading--list" id="column-list-title">${esc(c.name)} 記事一覧</h2>${renderCardList(ctx, items, 'h3', 'grid')}</section>
`, filePath);
  return html;
}

function buildAuthor(ctx, html, filePath, slug) {
  const p = ctx.peopleBySlug.get(slug);
  if (!p) throw new Error(`${filePath}: unknown author ${slug}`);
  const path_ = personUrl(p);
  const pageUrl = `${SITE_URL}${path_}`;
  const crumbs = [TOP_CRUMB, COLUMN_CRUMB, { name: p.name, path: path_ }];
  const items = ctx.articles.filter((a) => a.supervisor === p.id || a.author === p.id);

  html = replaceMarkers(html, 'COLUMN_HEAD', renderHead({
    path: path_, title: p.title, description: p.description, ogType: 'profile',
    schema: [
      {
        '@type': 'ProfilePage', '@id': `${pageUrl}#webpage`, url: pageUrl, name: p.name,
        description: p.description, inLanguage: 'ja', isPartOf: { '@id': `${SITE_URL}/#website` },
        breadcrumb: { '@id': `${pageUrl}#breadcrumb` }, mainEntity: { '@id': personId(p) },
      },
      personSchema(p),
      breadcrumbSchema(pageUrl, crumbs),
    ],
  }), filePath);
  html = replaceMarkers(html, 'COLUMN_BREADCRUMB', renderBreadcrumbHtml(crumbs), filePath);
  html = replaceMarkers(html, 'COLUMN_INTRO', `
<header class="column__intro column__intro--person">
  <div class="column__intro-photo"><img src="${p.image}" alt="${esc(p.name)}" width="${p.imageWidth}" height="${p.imageHeight}" /></div>
  <div class="column__intro-body">
    <h1 class="column__intro-title">${esc(p.name)}</h1>
    <ul class="column__careers">
${p.careers.map((line) => `      <li>${esc(line)}</li>`).join('\n')}
    </ul>
${p.bio.map((line) => `    <p class="column__intro-text">${esc(line)}</p>`).join('\n')}
  </div>
</header>
`, filePath);
  html = replaceMarkers(html, 'COLUMN_LIST', `
<section class="column__section" aria-labelledby="column-list-title">
  <h2 class="column__heading column__heading--list" id="column-list-title">${esc(p.name)}監修 記事一覧</h2>${renderCardList(ctx, items, 'h3', 'grid', p.id)}</section>
`, filePath);
  return html;
}

function stripTags(s) {
  return s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

// 本文の <h2 id="section-N"> / <h3 id="section-N-M"> から目次を作る（FAQの質問は column__faq-q クラスで除外）
function renderToc(body) {
  const re = /<h([23])\s+([^>]*)>([\s\S]*?)<\/h\1>/g;
  const tree = [];
  let m;
  while ((m = re.exec(body))) {
    const attrs = m[2];
    const idMatch = attrs.match(/id="([^"]+)"/);
    if (!idMatch || /column__faq-q/.test(attrs)) continue;
    const item = { id: idMatch[1], text: stripTags(m[3]), children: [] };
    if (m[1] === '2') tree.push(item);
    else if (tree.length) tree[tree.length - 1].children.push(item);
  }
  if (!tree.length) return '';
  const li = (item) => `<li><a href="#${item.id}">${esc(item.text)}</a>${item.children.length
    ? `<ol>${item.children.map((ch) => `<li><a href="#${ch.id}">${esc(ch.text)}</a></li>`).join('')}</ol>` : ''}</li>`;
  return `
<nav class="column__toc" aria-labelledby="column-toc-title">
  <p class="column__toc-title" id="column-toc-title">目次${ICON_LIST}</p>
  <ol class="column__toc-list">
    ${tree.map(li).join('\n    ')}
  </ol>
</nav>
`;
}

function decodeEntities(s) {
  return s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

// 本文の FAQ（.column__faq-item の h3.column__faq-q と .column__faq-a）から FAQPage を作る。
// 画面の文章と一致させるため、HTMLからタグを外した文章をそのまま使う。FAQがなければ null
function faqSchema(body, pageUrl) {
  const re = /<div class="column__faq-item">\s*<h3 class="column__faq-q"[^>]*>([\s\S]*?)<\/h3>\s*<div class="column__faq-a">([\s\S]*?)<\/div>\s*<\/div>/g;
  const items = [];
  let m;
  while ((m = re.exec(body))) {
    const question = decodeEntities(stripTags(m[1]));
    const paragraphs = [...m[2].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((p) => decodeEntities(stripTags(p[1])));
    const answer = (paragraphs.length ? paragraphs : [decodeEntities(stripTags(m[2]))]).join('\n');
    items.push({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } });
  }
  if (!items.length) return null;
  return { '@type': 'FAQPage', '@id': `${pageUrl}#faq`, mainEntity: items };
}

function buildArticle(ctx, html, filePath, slug) {
  const a = ctx.articles.find((x) => x.slug === slug);
  if (!a) throw new Error(`${filePath}: unknown article ${slug}`);
  const c = ctx.categories.get(a.category);
  const author = ctx.people.get(a.author);
  const sup = ctx.people.get(a.supervisor);
  const path_ = articleUrl(a);
  const pageUrl = `${SITE_URL}${path_}`;
  const crumbs = [TOP_CRUMB, COLUMN_CRUMB, { name: c.name, path: categoryUrl(c) }, { name: a.title, path: path_ }];
  const imageUrl = `${SITE_URL}${a.thumbnail}`;

  const peopleSchema = [personSchema(author)];
  if (sup.id !== author.id) peopleSchema.push(personSchema(sup));

  const bodyMatch = html.match(/<!-- COLUMN_BODY_START -->([\s\S]*?)<!-- COLUMN_BODY_END -->/);
  if (!bodyMatch) throw new Error(`${filePath}: COLUMN_BODY markers not found`);
  const faq = faqSchema(bodyMatch[1], pageUrl);

  html = replaceMarkers(html, 'COLUMN_HEAD', renderHead({
    path: path_, title: a.seoTitle, description: a.description, ogType: 'article',
    image: { url: imageUrl, width: a.thumbnailWidth, height: a.thumbnailHeight, alt: a.title },
    schema: [
      {
        '@type': 'WebPage', '@id': `${pageUrl}#webpage`, url: pageUrl, name: a.title,
        description: a.description, datePublished: jsonLdDate(a.published), dateModified: jsonLdDate(shownDate(a)), inLanguage: 'ja',
        isPartOf: { '@id': `${SITE_URL}/#website` }, breadcrumb: { '@id': `${pageUrl}#breadcrumb` },
        primaryImageOfPage: { '@type': 'ImageObject', url: imageUrl, width: a.thumbnailWidth, height: a.thumbnailHeight },
        reviewedBy: { '@id': personId(sup) },
      },
      {
        '@type': 'Article', '@id': `${pageUrl}#article`, headline: a.title, description: a.description,
        image: [imageUrl], datePublished: jsonLdDate(a.published), dateModified: jsonLdDate(shownDate(a)), inLanguage: 'ja',
        author: { '@id': personId(author) }, publisher: { '@id': `${SITE_URL}/#organization` },
        mainEntityOfPage: { '@id': `${pageUrl}#webpage` }, articleSection: c.name,
      },
      ...peopleSchema,
      breadcrumbSchema(pageUrl, crumbs),
      ...(faq ? [faq] : []),
    ],
  }), filePath);
  html = replaceMarkers(html, 'COLUMN_BREADCRUMB', renderBreadcrumbHtml(crumbs), filePath);

  html = replaceMarkers(html, 'COLUMN_ARTICLE_HEAD', `
<header class="column__article-head">
  <div class="column__card-meta">
    <a href="${categoryUrl(c)}" class="column__tag column__tag--link">${esc(c.name)}</a>
    ${renderDate(a)}
  </div>
  <h1 class="column__article-title">${esc(a.title)}</h1>
  <p class="column__person column__person--article"><a href="${personUrl(sup)}" class="column__person-link">${personIcon(sup, false)}<span class="column__person-text"><span class="column__person-name">${esc(sup.name)}</span>（${esc(sup.shortTitle)}）</span></a></p>
  <div class="column__eyecatch"><img src="${a.thumbnail}" alt="" width="${a.thumbnailWidth}" height="${a.thumbnailHeight}" fetchpriority="high" /></div>
</header>
`, filePath);

  const learnings = a.learnings || [];
  html = replaceMarkers(html, 'COLUMN_LEARNINGS', learnings.length ? `
<div class="column__learnings">
  <p class="column__learnings-title">${ICON_BOOKMARK}この記事でわかること</p>
  <ul class="column__list">
${learnings.map((l) => `    <li>${esc(l)}</li>`).join('\n')}
  </ul>
</div>
` : '', filePath);

  html = replaceMarkers(html, 'COLUMN_TOC', renderToc(bodyMatch[1]), filePath);
  html = replaceMarkers(html, 'COLUMN_CTA', renderInlineCta(), filePath);

  const shareText = encodeURIComponent(a.seoTitle);
  const shareUrl = encodeURIComponent(pageUrl);
  html = replaceMarkers(html, 'COLUMN_SHARE', `
<ul class="column__share" aria-label="この記事をシェアする">
  <li><a href="https://www.facebook.com/sharer/sharer.php?u=${shareUrl}" target="_blank" rel="noopener" class="column__share-link" aria-label="Facebookでシェア"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1877f2" /><path d="M13.3 19.5v-6.2h2.1l.3-2.4h-2.4V9.4c0-.7.2-1.2 1.2-1.2h1.3V6.1c-.2 0-1-.1-1.9-.1-1.9 0-3.2 1.2-3.2 3.3v1.7H8.6v2.4h2.1v6.2z" fill="#fff" /></svg></a></li>
  <li><a href="https://twitter.com/intent/tweet?url=${shareUrl}&amp;text=${shareText}" target="_blank" rel="noopener" class="column__share-link" aria-label="Xでシェア"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.7 8 10.3h-6.2l-4.9-6.3L5.4 21H2.3l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.5z" fill="#000" /></svg></a></li>
  <li><a href="https://b.hatena.ne.jp/entry/panel/?url=${shareUrl}" target="_blank" rel="noopener" class="column__share-link" aria-label="はてなブックマークに追加"><svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="4" fill="#00a4de" /><path d="M5.2 6.5h4.1c1.9 0 3.1.9 3.1 2.4 0 1-.6 1.7-1.5 2 1.2.2 1.9 1.1 1.9 2.3 0 1.8-1.3 2.8-3.4 2.8H5.2zm2.3 1.9v1.9h1.4c.8 0 1.2-.3 1.2-1s-.4-.9-1.2-.9zm0 3.6v2.1h1.6c.9 0 1.4-.4 1.4-1.1s-.5-1-1.4-1zM15.8 6.5h2.4v6.7h-2.4zm1.2 7.8a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8z" fill="#fff" /></svg></a></li>
</ul>
`, filePath);

  html = replaceMarkers(html, 'COLUMN_SUPERVISOR', `
<section class="column__supervisor" aria-label="監修者">
  <p class="column__supervisor-label">監修者</p>
  <div class="column__supervisor-photo"><img src="${sup.image}" alt="" width="${sup.imageWidth}" height="${sup.imageHeight}" loading="lazy" /></div>
  <div class="column__supervisor-body">
    <p class="column__supervisor-name"><a href="${personUrl(sup)}">${esc(sup.name)}</a></p>
    <p class="column__supervisor-title">${esc(sup.affiliation)} ${esc(sup.jobTitle)}</p>
${sup.bio.map((line) => `    <p class="column__supervisor-text">${esc(line)}</p>`).join('\n')}
  </div>
</section>
`, filePath);

  const related = ctx.articles.filter((x) => x.category === a.category && x.slug !== a.slug);
  html = replaceMarkers(html, 'COLUMN_RELATED', `${related.length ? `
<section class="column__section column__related" aria-labelledby="column-related-title">
  <h2 class="column__heading" id="column-related-title">関連記事</h2>${renderCardList(ctx, related, 'h3', 'grid')}</section>
` : ''}
<p class="column__more"><a href="${categoryUrl(c)}" class="column__more-link">${esc(c.name)}の記事をもっと見る</a></p>
`, filePath);
  return html;
}

// ---------- main ----------

function findPages(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...findPages(full));
    else if (entry.name === 'index.html') out.push(full);
  }
  return out;
}

function main() {
  const ctx = loadData();
  console.log(`build-column: 記事 ${ctx.articles.length} 件を読み込みました。`);
  for (const filePath of findPages(COLUMN_DIR)) {
    let html = fs.readFileSync(filePath, 'utf8');
    const m = html.match(/<body[^>]*data-column-page="([^"]+)"/);
    if (!m) {
      console.log(`  skip（data-column-page なし）: ${path.relative(WEBSITE_DIR, filePath)}`);
      continue;
    }
    const [type, slug] = m[1].split(':');
    if (type === 'top') html = buildTop(ctx, html, filePath);
    else if (type === 'category') html = buildCategory(ctx, html, filePath, slug);
    else if (type === 'author') html = buildAuthor(ctx, html, filePath, slug);
    else if (type === 'article') html = buildArticle(ctx, html, filePath, slug);
    else throw new Error(`${filePath}: unknown page type ${type}`);

    html = replaceMarkers(html, 'COLUMN_SIDEBAR', renderSidebar(ctx), filePath);
    html = replaceMarkers(html, 'COLUMN_BOTTOM_CTA', renderBottomCta(), filePath);
    // 生成部分は LF で組み立てるので、元のファイルの改行（CRLF / LF）にそろえてから書き出す
    const eol = /\r\n/.test(fs.readFileSync(filePath, 'utf8')) ? '\r\n' : '\n';
    html = html.replace(/\r?\n/g, eol);
    fs.writeFileSync(filePath, html, 'utf8');
    console.log(`  ${path.relative(WEBSITE_DIR, filePath)}: ${m[1]}`);
  }
  console.log('build-column: 完了しました。');
}

main();
