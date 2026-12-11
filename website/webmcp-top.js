/*!
 * AI MONBAN WebMCP（トップページ用）
 *
 * 登録するツール：
 *   - get_ai_monban_overview（読み取り系）
 *   - open_document_request_page（ページを移動する）
 *
 * WebMCPに対応していないブラウザでは何もしない。
 * 入力値や個人情報は、URL・データレイヤー・コンソールに出さない。
 *
 * 設定（テスト専用。テストページで移動先を差し替えるときに、このJSより前に定義する。本番では不要）：
 *   window.AI_MONBAN_WEBMCP_CONFIG = { documentRequestUrl: "/download/" };
 */
(function () {
  "use strict";

  // JSが二重に読み込まれた場合に、同じ名前のツールを二度登録しない
  if (window.__aiMonbanWebMCPTopLoaded) return;
  window.__aiMonbanWebMCPTopLoaded = true;

  var CONFIG = window.AI_MONBAN_WEBMCP_CONFIG || {};

  // ---- open_document_request_page の設定 ----
  var DOCUMENT_REQUEST = {
    URL: CONFIG.documentRequestUrl || "/download/",
    // 実行結果をAIに返してから移動するまでの待ち時間（ミリ秒）。動作確認の結果を見て調整する
    NAVIGATION_DELAY_MS: typeof CONFIG.navigationDelayMs === "number" ? CONFIG.navigationDelayMs : 500,
    // ユーザーの目に触れる可能性があるため、ツール名ではなく表示名を使う
    MESSAGE:
      "資料請求ページ（https://ai-monban.com/download/）に移動します。移動後のページでは、「資料請求フォームに入力」ツールで、会社名・姓・名・メールアドレスをフォームに入力できます。プライバシーポリシーへの同意と送信は、ユーザー本人が画面上で行います。"
  };

  // ---- 計測（GTMのデータレイヤー）。名前は検証フェーズで見直す可能性があるため定数にまとめる ----
  var ANALYTICS = {
    EVENT_NAME: "webmcp_tool_call",
    PARAM_TOOL_NAME: "webmcp_tool_name",
    PARAM_RESULT: "webmcp_result",
    RESULT: {
      SUCCESS: "success",
      JSONLD_NOT_FOUND: "jsonld_not_found",
      NAVIGATED: "navigated"
    }
  };

  // ---- get_ai_monban_overview の固定値 ----
  var OVERVIEW = {
    PROVIDER: "株式会社DataSign",
    LINKS: [
      { label: "料金プラン", url: "https://ai-monban.com/#pricing" },
      { label: "よくある質問", url: "https://ai-monban.com/#faq" },
      { label: "サービス資料（無料）の請求", url: "https://ai-monban.com/download/" },
      { label: "お問い合わせ", url: "https://ai-monban.com/#contact" }
    ],
    ERROR_MESSAGE: "製品情報を読み込めませんでした。https://ai-monban.com/ をご確認ください。"
  };

  function trackToolCall(toolName, result) {
    try {
      window.dataLayer = window.dataLayer || [];
      var data = { event: ANALYTICS.EVENT_NAME };
      data[ANALYTICS.PARAM_TOOL_NAME] = toolName;
      data[ANALYTICS.PARAM_RESULT] = result;
      window.dataLayer.push(data);
    } catch (e) {
      // 計測の失敗でツールの動作を止めない
    }
  }

  // ---- JSON-LD から WebApplication のノードを探す ----
  function hasType(node, typeName) {
    if (!node || typeof node !== "object") return false;
    var t = node["@type"];
    if (typeof t === "string") return t === typeName;
    if (Array.isArray(t)) return t.indexOf(typeName) !== -1;
    return false;
  }

  function collectNodes(value, out) {
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) collectNodes(value[i], out);
    } else if (value && typeof value === "object") {
      out.push(value);
      if (Array.isArray(value["@graph"])) collectNodes(value["@graph"], out);
    }
  }

  function findWebApplicationNode() {
    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (var i = 0; i < scripts.length; i++) {
      var parsed;
      try {
        parsed = JSON.parse(scripts[i].textContent);
      } catch (e) {
        continue; // 解析できないブロックは読み飛ばし、他のブロックを探す
      }
      var nodes = [];
      collectNodes(parsed, nodes);
      for (var j = 0; j < nodes.length; j++) {
        if (hasType(nodes[j], "WebApplication")) return nodes[j];
      }
    }
    return null;
  }

  function isStringArray(value) {
    if (!Array.isArray(value) || value.length === 0) return false;
    for (var i = 0; i < value.length; i++) {
      if (typeof value[i] !== "string") return false;
    }
    return true;
  }

  // ---- ツール：get_ai_monban_overview ----
  var getAiMonbanOverview = {
    name: "get_ai_monban_overview",
    title: "AI MONBANの製品概要を取得",
    description:
      "AIゲートウェイ「AI MONBAN」の製品概要を取得できるツールです。AI MONBANとは何か、主な機能、提供元を知りたいときに使えます。料金プラン、よくある質問、サービス資料の請求、お問い合わせについては、取得結果に含まれる各ページへのリンクで確認できます。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    execute: function () {
      var node = findWebApplicationNode();
      // description と featureList はJSON-LDの値を加工せずに返す
      if (!node || typeof node.description !== "string" || !isStringArray(node.featureList)) {
        trackToolCall("get_ai_monban_overview", ANALYTICS.RESULT.JSONLD_NOT_FOUND);
        return Promise.resolve({ status: "error", message: OVERVIEW.ERROR_MESSAGE });
      }
      trackToolCall("get_ai_monban_overview", ANALYTICS.RESULT.SUCCESS);
      return Promise.resolve({
        status: "success",
        name: node.name,
        alternateName: node.alternateName,
        provider: OVERVIEW.PROVIDER,
        description: node.description,
        featureList: node.featureList,
        links: OVERVIEW.LINKS
      });
    }
  };

  // ---- ツール：open_document_request_page ----
  var openDocumentRequestPage = {
    name: "open_document_request_page",
    title: "資料請求ページを開く",
    description:
      "AI MONBANの無料のサービス資料を請求するためのフォームページ（https://ai-monban.com/download/）を開くツールです。ユーザーがAI MONBANの資料請求や資料ダウンロードを希望したときに使えます。移動先のページでは、会社名・姓・名・メールアドレスをフォームに入力するツールが使えます。プライバシーポリシーへの同意と送信は、ユーザー本人が画面上で行います。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: false },
    execute: function (input, options) {
      trackToolCall("open_document_request_page", ANALYTICS.RESULT.NAVIGATED);
      // 先に実行結果を返し、少し待ってから移動する。
      // 入力内容はURLパラメータで引き継がない（個人情報をURLに載せないため）
      var timer = setTimeout(function () {
        window.location.assign(DOCUMENT_REQUEST.URL);
      }, DOCUMENT_REQUEST.NAVIGATION_DELAY_MS);
      var signal = options && options.signal;
      if (signal && typeof signal.addEventListener === "function") {
        signal.addEventListener("abort", function () { clearTimeout(timer); });
      }
      return Promise.resolve({ status: "success", message: DOCUMENT_REQUEST.MESSAGE });
    }
  };

  // ---- 登録 ----
  function getModelContext() {
    if (document.modelContext && typeof document.modelContext.registerTool === "function") {
      return document.modelContext;
    }
    if (navigator.modelContext && typeof navigator.modelContext.registerTool === "function") {
      return navigator.modelContext;
    }
    return null;
  }

  function registerTool(modelContext, tool) {
    try {
      var result = modelContext.registerTool(tool);
      // Promiseを返す実装・返さない実装の両方に対応する
      if (result && typeof result.then === "function") {
        result.then(null, function (e) {
          console.warn("[AI MONBAN WebMCP] ツールを登録できませんでした：" + tool.name, e && e.name);
        });
      }
    } catch (e) {
      console.warn("[AI MONBAN WebMCP] ツールを登録できませんでした：" + tool.name, e && e.name);
    }
  }

  var modelContext = getModelContext();
  if (!modelContext) return; // WebMCP非対応のブラウザでは通常のページとして動く

  registerTool(modelContext, getAiMonbanOverview);
  registerTool(modelContext, openDocumentRequestPage);
})();
