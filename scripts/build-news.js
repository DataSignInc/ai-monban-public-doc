'use strict';

const fs = require('fs');
const path = require('path');

const WEBSITE_DIR = path.join(__dirname, '..', 'website');
const DATA_PATH = path.join(WEBSITE_DIR, 'news', 'news-data.json');

const MARKER_START = '<!-- NEWS_LIST_START -->';
const MARKER_END = '<!-- NEWS_LIST_END -->';

const SCHEMA_MARKER_START = '<!-- ARTICLE_SCHEMA_START -->';
const SCHEMA_MARKER_END = '<!-- ARTICLE_SCHEMA_END -->';

const SITE_URL = 'https://ai-monban.com';

// トップページ以外の全ページで実体として複製する（@id参照だけに頼らない）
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

const CATEGORY_LABELS = {
  'info': 'お知らせ',
  'press-release': 'プレスリリース',
};

function formatDate(isoDate) {
  return isoDate.replace(/-/g, '.');
}

function categoryLabel(category) {
  return CATEGORY_LABELS[category] || category;
}

// トップページ（index.html）用：<time> + <span> + <a> を並置する構造
function renderTopPageItem(item) {
  return `      <li class="news__item">
        <time class="news__date" datetime="${item.date}">${formatDate(item.date)}</time>
        <span class="news__badge">${categoryLabel(item.category)}</span>
        <a href="/news/${item.slug}/" class="news__link">${item.title}</a>
      </li>`;
}

// news/ 配下の一覧ページ用：<a class="news__item-link"> で全体を包む構造
function renderListPageItem(item) {
  return `      <li class="news__item">
        <a href="/news/${item.slug}/" class="news__item-link">
          <time class="news__date" datetime="${item.date}">${formatDate(item.date)}</time>
          <span class="news__badge">${categoryLabel(item.category)}</span>
          <span class="news__title">${item.title}</span>
        </a>
      </li>`;
}

function injectBetweenMarkers(filePath, startMarker, endMarker, inner) {
  const html = fs.readFileSync(filePath, 'utf8');
  const startIdx = html.indexOf(startMarker);
  const endIdx = html.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1) {
    throw new Error(`${filePath}: ${startMarker} / ${endMarker} marker not found`);
  }

  const updated =
    html.slice(0, startIdx) +
    startMarker +
    inner +
    endMarker +
    html.slice(endIdx + endMarker.length);

  fs.writeFileSync(filePath, updated, 'utf8');
  return html;
}

function injectList(filePath, items, renderItem) {
  const body = items.map(renderItem).join('\n');
  const inner = body ? `\n${body}\n      ` : '';
  injectBetweenMarkers(filePath, MARKER_START, MARKER_END, inner);
  console.log(`  ${path.relative(WEBSITE_DIR, filePath)}: ${items.length}件`);
}

// 記事ページの <head> に既にある meta description をそのまま構造化データに使う
function extractMetaDescription(html) {
  const match = html.match(/<meta name="description" content="([^"]*)"\s*\/?>/);
  if (!match) {
    throw new Error('meta description not found');
  }
  return match[1];
}

function buildArticleSchema(item, description) {
  const articleUrl = `${SITE_URL}/news/${item.slug}/`;
  const categoryUrl = `${SITE_URL}/news/${item.category}/`;
  const categoryName = categoryLabel(item.category);

  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      ...ORGANIZATION_AND_WEBSITE,
      {
        '@type': 'WebPage',
        '@id': `${articleUrl}#webpage`,
        url: articleUrl,
        name: item.title,
        description,
        datePublished: item.date,
        dateModified: item.date,
        inLanguage: 'ja',
        isPartOf: { '@id': `${SITE_URL}/#website` },
        breadcrumb: { '@id': `${articleUrl}#breadcrumb` },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${articleUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'AI MONBAN', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'ニュース', item: `${SITE_URL}/news/` },
          { '@type': 'ListItem', position: 3, name: categoryName, item: categoryUrl },
          { '@type': 'ListItem', position: 4, name: item.title, item: articleUrl },
        ],
      },
    ],
  };

  const json = JSON.stringify(graph, null, 2).split('\n').join('\n  ');
  return `\n  <script type="application/ld+json">\n  ${json}\n  </script>\n  `;
}

function injectArticleSchema(item) {
  const filePath = path.join(WEBSITE_DIR, 'news', item.slug, 'index.html');
  const html = fs.readFileSync(filePath, 'utf8');
  const description = extractMetaDescription(html);
  const inner = buildArticleSchema(item, description);
  injectBetweenMarkers(filePath, SCHEMA_MARKER_START, SCHEMA_MARKER_END, inner);
  console.log(`  ${path.relative(WEBSITE_DIR, filePath)}: schema更新`);
}

function main() {
  const items = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const sorted = [...items].sort((a, b) => b.date.localeCompare(a.date));

  const topItems = sorted.slice(0, 3);
  const infoItems = sorted.filter((item) => item.category === 'info');
  const pressItems = sorted.filter((item) => item.category === 'press-release');

  console.log(`build-news: news-data.json から ${sorted.length} 件を読み込みました。`);

  injectList(path.join(WEBSITE_DIR, 'index.html'), topItems, renderTopPageItem);
  injectList(path.join(WEBSITE_DIR, 'news', 'index.html'), sorted, renderListPageItem);
  injectList(path.join(WEBSITE_DIR, 'news', 'info', 'index.html'), infoItems, renderListPageItem);
  injectList(path.join(WEBSITE_DIR, 'news', 'press-release', 'index.html'), pressItems, renderListPageItem);

  for (const item of sorted) {
    injectArticleSchema(item);
  }

  console.log('build-news: 完了しました。');
}

main();
