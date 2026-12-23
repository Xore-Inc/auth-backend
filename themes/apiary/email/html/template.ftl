<#-- The shell of every message the identity provider sends, in the look of
     the dashboard ("Verbatim"). base/email's own template.ftl (the only
     upstream file this macro replaces) is bare: <html><body><#nested>
     </body></html>. Every message's own text (password-reset.ftl,
     email-verification.ftl and the rest) arrives as plain <p> and <a> tags
     without a class, so the styling here reaches them as bare tags; none of
     those templates and no message text is touched. Presentation only.

     A table layout with inline styles: mail programs (Outlook above all) do
     not reliably honour linked sheets or a <style> block. The <style> blocks
     are an addition for the programs that do (Apple Mail, some Gmail apps)
     and carry the dark mode; nothing depends on them. Every colour is a
     literal value of a role in the dashboard's tokens.css, light and dark:
     mail has no custom properties to speak of, and no web fonts, so the
     words are set in the system's own sans.

     The page is paper under an ink rule: the name, marked, as the logo is;
     the message; a thin rule; who sent it.

     url.resourcesUrl can be absent (ContextNotActiveException when a message
     is sent outside a request, a scheduled task for example). <#if url??>
     keeps that path to the name drawn in the mail itself instead of failing
     the send. The picture carries the same marker and ink as its ground and
     text, so a program that blocks pictures shows the name the same way. -->
<#macro emailLayout>
<!DOCTYPE html>
<html lang="${locale.language}" dir="${(ltr)?then('ltr','rtl')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>APIARY</title>
<style>
  @media (prefers-color-scheme: dark) {
    .apiary-email-bg { background: #232327 !important; }
    .apiary-email-head { border-bottom-color: #ecebe6 !important; }
    .apiary-email-text, .apiary-email-text p { color: #ecebe6 !important; }
    .apiary-email-text a { color: #ecebe6 !important; }
    .apiary-email-footer { border-top-color: #3b3b42 !important; color: #a8a8a2 !important; }
  }
</style>
</head>
<body class="apiary-email-bg" style="margin:0; padding:0; background:#f6f5f1; font-family: -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;">
  <table role="presentation" class="apiary-email-bg" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f5f1;">
    <tr>
      <td align="center" style="padding: 40px 16px;">
        <table role="presentation" class="apiary-email-card" width="480" cellpadding="0" cellspacing="0" style="max-width:480px; width:100%;">
          <tr>
            <td class="apiary-email-head" align="${(ltr)?then('left','right')}" style="padding: 0 0 20px; border-bottom:1px solid #17171a;">
              <#if url??>
                <img src="${url.resourcesUrl}/img/apiary-wordmark-c2324131.png" width="111" height="24" alt="APIARY" style="display:block; width:111px; height:24px; border:0; background:#ffe600; color:#17171a; font-family: -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; font-size:18px; font-weight:bold; line-height:24px; text-align:center;">
              <#else>
                <span style="display:inline-block; padding:2px 8px; background:#ffe600; color:#17171a; font-family: -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; font-size:18px; font-weight:bold; line-height:24px;">APIARY</span>
              </#if>
            </td>
          </tr>
          <tr>
            <td class="apiary-email-text" style="padding: 28px 0 32px; color:#17171a; font-size:16px; line-height:1.6;">
              <style>
                .apiary-email-text p { margin: 0 0 16px; }
                .apiary-email-text p:last-child { margin-bottom: 0; }
                .apiary-email-text a { color: #17171a; text-decoration: underline; }
              </style>
              <#nested>
            </td>
          </tr>
          <tr>
            <td class="apiary-email-footer" style="padding: 16px 0 0; border-top:1px solid #d5d3cb; color:#55555b; font-size:13px; line-height:1.5;">
              This message was sent by ${realmName}. If you weren't expecting it, you can safely ignore it.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
</#macro>
