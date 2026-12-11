/*!
 * AI MONBAN WebMCP（/download/ 用）
 *
 * 登録するツール：
 *   - fill_document_request_form（書き込み系。入力までを行い、同意と送信は本人が行う）
 *
 * WebMCPに対応していないブラウザでは何もしない。
 * 入力値や個人情報は、URL・データレイヤー・コンソールに出さない。
 * 会社名・姓・名・メールアドレスの4項目以外（同意チェックボックス・非表示項目・送信ボタンなど）には、
 * コード上でも一切手を加えない。
 */
(function () {
  "use strict";

  // JSが二重に読み込まれた場合に、同じ名前のツールを二度登録しない
  if (window.__aiMonbanWebMCPDownloadLoaded) return;
  window.__aiMonbanWebMCPDownloadLoaded = true;

  // ---- 計測（GTMのデータレイヤー）。名前は検証フェーズで見直す可能性があるため定数にまとめる ----
  var ANALYTICS = {
    EVENT_NAME: "webmcp_tool_call",
    PARAM_TOOL_NAME: "webmcp_tool_name",
    PARAM_RESULT: "webmcp_result",
    RESULT: {
      SUCCESS: "success",
      FORM_NOT_READY: "form_not_ready",
      INVALID_INPUT: "invalid_input",
      INVALID_EMAIL: "invalid_email",
      FILL_FAILED: "fill_failed",
      EMAIL_REJECTED: "email_rejected"
    }
  };

  // ---- HubSpotフォーム ----
  var HUBSPOT_FORM = {
    FORM_ID: "96f5ba71-541d-4f25-bdc1-a918a4b7a26a",
    IFRAME_SELECTOR: "iframe.hs-form-iframe",
    // HubSpotが入力欄ごとに表示するエラー（項目の枠 .hs-form-field の中の .hs-error-msg）
    FIELD_CONTAINER_SELECTOR: ".hs-form-field",
    ERROR_MESSAGE_SELECTOR: ".hs-error-msg",
    // 入力後、HubSpotのメールアドレスの確認（サーバーへの問い合わせ）の結果を待つ時間（ミリ秒）
    EMAIL_CHECK_WAIT_MS: 2000,
    // ツールが値を入れる項目（これ以外の項目には触らない）
    FIELDS: [
      { name: "company", label: "会社名" },
      { name: "lastname", label: "姓" },
      { name: "firstname", label: "名" },
      { name: "email", label: "メールアドレス" }
    ]
  };

  var MESSAGES = {
    FORM_NOT_READY: "フォームの読み込みが完了していません。数秒待ってから再度実行してください。",
    emptyInput: function (labels) {
      return labels.join("・") + "が空です。ユーザーに確認してください。";
    },
    emailRejected: function (hubspotMessage) {
      return "メールアドレスがフォームで受け付けられませんでした（画面の表示：「" + hubspotMessage + "」）。ユーザーに別のメールアドレスを確認してください。";
    },
    INVALID_EMAIL: "メールアドレスの形式が正しくありません。ユーザーに確認してください。",
    FILL_FAILED: "フォームへの入力を反映できませんでした。画面上で直接入力していただくようユーザーに案内してください。"
  };

  function successMessage(v) {
    return (
      "資料請求フォームに次の内容を入力しました。\n" +
      "会社名：" + v.company + "／姓：" + v.lastname + "／名：" + v.firstname + "／メールアドレス：" + v.email + "\n" +
      "画面上で入力内容をご確認のうえ、プライバシーポリシーへの同意にチェックを入れて、送信ボタンを押してください。送信後に完了ページが表示され、入力したメールアドレスに資料が届きます。"
    );
  }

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

  // ---- フォームの取得 ----
  // HubSpotの埋め込みコードは変更しないため、描画完了はツールの実行時にDOMで確認する。
  // フォームは同一オリジンのiframe内に描画される。念のため、ページ本体に直接描画された場合も探す。
  function findFormIn(doc, win) {
    if (!doc) return null;
    var form = doc.querySelector("form.hsForm_" + HUBSPOT_FORM.FORM_ID);
    if (!form) return null;
    var inputs = {};
    for (var i = 0; i < HUBSPOT_FORM.FIELDS.length; i++) {
      var name = HUBSPOT_FORM.FIELDS[i].name;
      var input = form.querySelector('input[name="' + name + '"]');
      if (!input) return null;
      inputs[name] = input;
    }
    return { win: win, inputs: inputs };
  }

  function findHubSpotForm() {
    var iframes = document.querySelectorAll(HUBSPOT_FORM.IFRAME_SELECTOR);
    for (var i = 0; i < iframes.length; i++) {
      var doc = null;
      try {
        doc = iframes[i].contentDocument;
      } catch (e) {
        continue; // 別オリジンのiframeは操作できない
      }
      var found = findFormIn(doc, iframes[i].contentWindow);
      if (found) return found;
    }
    return findFormIn(document, window);
  }

  // ---- 入力 ----
  // HubSpotのフォームはReactで作られており、値を代入するだけでは入力として認識されない。
  // 入力欄のネイティブのsetterで値を入れ、人が入力したときと同じイベントを発生させる。
  // フォーカスのイベントは発生させるが、実際のフォーカスは移動しない。
  function fillInput(win, input, value) {
    var FocusEvt = win.FocusEvent || FocusEvent;
    var Evt = win.Event || Event;
    var proto = (win.HTMLInputElement || HTMLInputElement).prototype;
    var setter = Object.getOwnPropertyDescriptor(proto, "value").set;

    input.dispatchEvent(new FocusEvt("focus"));
    input.dispatchEvent(new FocusEvt("focusin", { bubbles: true }));
    setter.call(input, value);
    input.dispatchEvent(new Evt("input", { bubbles: true }));
    input.dispatchEvent(new Evt("change", { bubbles: true }));
    input.dispatchEvent(new FocusEvt("blur"));
    input.dispatchEvent(new FocusEvt("focusout", { bubbles: true }));
  }

  // Reactの内部の値（あれば）が画面の値と一致しているか。確認できない場合は一致として扱う
  function isRecognizedByReact(input) {
    var keys = Object.keys(input);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf("__reactProps") === 0) {
        var props = input[keys[i]];
        if (props && typeof props.value === "string") return props.value === input.value;
      }
    }
    return true;
  }

  // HubSpotが入力欄に表示しているエラーの文言。見つからない場合（画面の構造が変わった場合を含む）は空文字
  function getHubSpotFieldError(input) {
    try {
      var container = input.closest(HUBSPOT_FORM.FIELD_CONTAINER_SELECTOR);
      if (!container) return "";
      var msgs = container.querySelectorAll(HUBSPOT_FORM.ERROR_MESSAGE_SELECTOR);
      for (var i = 0; i < msgs.length; i++) {
        var text = (msgs[i].textContent || "").trim();
        if (text) return text;
      }
    } catch (e) {
      // 検知できない場合は、エラーが無いものとして扱う
    }
    return "";
  }

  // 緩い形式チェック（xxx@yyy.zz）。厳密な検証はHubSpot側で行われる
  function isEmailLike(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function result(status, resultType, message) {
    trackToolCall("fill_document_request_form", resultType);
    return { status: status, message: message };
  }

  // ---- ツール：fill_document_request_form ----
  var fillDocumentRequestForm = {
    name: "fill_document_request_form",
    title: "資料請求フォームに入力",
    description:
      "AI MONBANの資料請求フォームに、会社名・姓・名・メールアドレスを入力するツールです。ユーザーから資料請求に必要な情報を受け取ったときに使えます。入力までを行い、プライバシーポリシーへの同意と送信は、ユーザー本人が画面上で内容を確認してから行います。",
    inputSchema: {
      type: "object",
      properties: {
        company: { type: "string", description: "ユーザーの会社名" },
        lastname: { type: "string", description: "ユーザーの姓" },
        firstname: { type: "string", description: "ユーザーの名" },
        email: { type: "string", description: "ユーザーのメールアドレス" }
      },
      required: ["company", "lastname", "firstname", "email"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false },
    execute: function (input) {
      var values = {};
      for (var i = 0; i < HUBSPOT_FORM.FIELDS.length; i++) {
        var name = HUBSPOT_FORM.FIELDS[i].name;
        values[name] = input && typeof input[name] === "string" ? input[name].trim() : "";
      }

      var form = findHubSpotForm();
      if (!form) {
        return Promise.resolve(result("error", ANALYTICS.RESULT.FORM_NOT_READY, MESSAGES.FORM_NOT_READY));
      }
      // 空や空白だけの値は、フォームに入れる前に止める
      var emptyLabels = [];
      for (var m = 0; m < HUBSPOT_FORM.FIELDS.length; m++) {
        if (!values[HUBSPOT_FORM.FIELDS[m].name]) emptyLabels.push(HUBSPOT_FORM.FIELDS[m].label);
      }
      if (emptyLabels.length) {
        return Promise.resolve(result("error", ANALYTICS.RESULT.INVALID_INPUT, MESSAGES.emptyInput(emptyLabels)));
      }
      if (!isEmailLike(values.email)) {
        return Promise.resolve(result("error", ANALYTICS.RESULT.INVALID_EMAIL, MESSAGES.INVALID_EMAIL));
      }

      try {
        for (var j = 0; j < HUBSPOT_FORM.FIELDS.length; j++) {
          var n = HUBSPOT_FORM.FIELDS[j].name;
          fillInput(form.win, form.inputs[n], values[n]);
        }
      } catch (e) {
        return Promise.resolve(result("error", ANALYTICS.RESULT.FILL_FAILED, MESSAGES.FILL_FAILED));
      }

      // Reactの再描画を待ってから、各欄の値を読み戻して反映を確認する
      var READBACK_WAIT_MS = 100;
      var actual = {};
      return wait(READBACK_WAIT_MS)
        .then(function () {
          for (var k = 0; k < HUBSPOT_FORM.FIELDS.length; k++) {
            var f = HUBSPOT_FORM.FIELDS[k].name;
            var el = form.inputs[f];
            if (!el.isConnected || !el.value || !isRecognizedByReact(el)) return false;
            actual[f] = el.value;
          }
          return true;
        })
        .then(function (filled) {
          if (!filled) return result("error", ANALYTICS.RESULT.FILL_FAILED, MESSAGES.FILL_FAILED);
          // HubSpotのメールアドレスの確認結果を待ち、エラーが表示されていれば返す。
          // 検知できなかった場合は成功として返す（画面の構造が変わっても、入力までの動きは変わらない）
          return wait(Math.max(0, HUBSPOT_FORM.EMAIL_CHECK_WAIT_MS - READBACK_WAIT_MS)).then(function () {
            var emailError = getHubSpotFieldError(form.inputs.email);
            if (emailError) {
              return result("error", ANALYTICS.RESULT.EMAIL_REJECTED, MESSAGES.emailRejected(emailError));
            }
            return result("success", ANALYTICS.RESULT.SUCCESS, successMessage(actual));
          });
        });
    }
  };

  // ---- 登録（ページ本体で登録する。HubSpotフォームのiframe内では登録しない） ----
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
      var r = modelContext.registerTool(tool);
      // Promiseを返す実装・返さない実装の両方に対応する
      if (r && typeof r.then === "function") {
        r.then(null, function (e) {
          console.warn("[AI MONBAN WebMCP] ツールを登録できませんでした：" + tool.name, e && e.name);
        });
      }
    } catch (e) {
      console.warn("[AI MONBAN WebMCP] ツールを登録できませんでした：" + tool.name, e && e.name);
    }
  }

  var modelContext = getModelContext();
  if (!modelContext) return; // WebMCP非対応のブラウザでは通常のページとして動く

  registerTool(modelContext, fillDocumentRequestForm);
})();
