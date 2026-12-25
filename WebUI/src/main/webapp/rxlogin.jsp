<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" %>
<%@ page import="java.util.*" %>
<%@ page import="com.percussion.server.PSServer" %>
<%@ page import="com.percussion.servlets.PSAuthCsrfGuard" %>
<%@ page import="com.percussion.i18n.PSI18nUtils" %>
<%@ page import="com.percussion.i18n.PSLocaleManager" %>
<%@ page import="com.percussion.i18n.PSLocale" %>
<%@ page import="com.percussion.i18n.PSLocaleLoginSelection" %>
<%@ page import="com.percussion.i18n.PSLocaleFormat" %>
<%@ page import="com.percussion.i18n.PSLocaleFormatCatalog" %>
<%@ page import="com.percussion.services.auth.PSAuthServiceLocator" %>
<%@ page import="com.percussion.services.auth.sso.IPSSsoLoginPolicyService" %>
<%@ page import="com.percussion.services.auth.sso.PSSsoLocalLoginPolicy" %>
<%@ taglib uri="http://www.owasp.org/index.php/Category:OWASP_CSRFGuard_Project/Owasp.CsrfGuard.tld" prefix="csrf" %>
<%--
  React Login SPA host (product front door).
  Auth remains POST /login — this page hosts the React UI + XSS-safe bootstrap.
  Classic markup (rxlogin-classic.jsp) was removed in PR-8.
--%>
<%!
    private static String jsonString(String s) {
        if (s == null) {
            return "null";
        }
        StringBuilder sb = new StringBuilder(s.length() + 16);
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '\\': sb.append("\\\\"); break;
                case '"': sb.append("\\\""); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                case '<': sb.append("\\u003c"); break;
                case '>': sb.append("\\u003e"); break;
                case '&': sb.append("\\u0026"); break;
                case '\u2028': sb.append("\\u2028"); break;
                case '\u2029': sb.append("\\u2029"); break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        sb.append('"');
        return sb.toString();
    }
%>
<%
    String username = request.getParameter("j_username");
    String requestedLocale = request.getParameter("j_locale");
    String error = request.getParameter("j_error");

    if (username == null) {
        username = "";
    }

    String loginComplete = PSServer.getServerProps().getProperty("loginAutoComplete");
    String autocomplete = "on";
    if (loginComplete != null && loginComplete.equalsIgnoreCase("off")) {
        autocomplete = "off";
    }

    // Default post-login: index.jsp dispatcher resolves homepage preference
    // (Architecture / Navigation → SPA architecture). Explicit return URLs
    // still win. Query contract only — never # fragments. (#3219)
    String defaultRedirect = "/cm/app/";
    String returnParam = request.getParameter("return");
    boolean allowedReturn = returnParam != null
            && (returnParam.startsWith("/cm/app/spa.jsp")
                || "/cm/app".equals(returnParam)
                || "/cm/app/".equals(returnParam)
                || returnParam.startsWith("/cm/app?")
                || returnParam.startsWith("/cm/app/?"))
            && !returnParam.contains("..")
            && !returnParam.contains("://")
            && !returnParam.contains("#")
            && returnParam.length() < 2048;
    if (allowedReturn) {
        defaultRedirect = returnParam;
    }

    // Login list: hide base locales when an active regional sibling exists; default en-us.
    PSLocaleManager locManager = PSLocaleManager.getInstance();
    List<PSLocale> allLocales = new ArrayList<>();
    Iterator<PSLocale> allIt = locManager.getLocales();
    while (allIt.hasNext()) {
        allLocales.add(allIt.next());
    }
    List<PSLocale> loginLocales = PSLocaleLoginSelection.forLoginDropdown(allLocales);
    String locale = PSLocaleLoginSelection.resolveSelectedLocale(
            requestedLocale, PSI18nUtils.getSystemLanguage(), loginLocales);

    StringBuilder localesJson = new StringBuilder();
    localesJson.append('[');
    boolean first = true;
    for (PSLocale loc : loginLocales) {
        if (!first) {
            localesJson.append(',');
        }
        first = false;
        localesJson.append('{')
                .append("\"name\":").append(jsonString(loc.getName())).append(',')
                .append("\"displayName\":").append(jsonString(loc.getDisplayName()))
                .append('}');
    }
    localesJson.append(']');

    // Locale format profile for UI (dir, date/currency patterns). Keyed by language string;
    // customer locales inherit regional → language-only → en-us.
    PSLocaleFormat localeFormat = PSLocaleFormatCatalog.resolve(locale);
    String textDir = localeFormat.getTextDir() != null ? localeFormat.getTextDir() : "ltr";
    StringBuilder formatJson = new StringBuilder();
    formatJson.append('{');
    boolean fFirst = true;
    for (Map.Entry<String, Object> e : localeFormat.toBootstrapMap().entrySet()) {
        if (!fFirst) {
            formatJson.append(',');
        }
        fFirst = false;
        formatJson.append(jsonString(e.getKey())).append(':');
        Object v = e.getValue();
        if (v instanceof Number) {
            formatJson.append(v.toString());
        } else {
            formatJson.append(jsonString(String.valueOf(v)));
        }
    }
    formatJson.append('}');

    // Session-bound CSRF token for public /auth/* POST endpoints (passkey sign-in).
    String authCsrfToken = new PSAuthCsrfGuard().ensureSessionToken(request);

    // SSO_ONLY / break-glass policy for the React login page (#8981). Fail-soft: any
    // policy-service failure renders the hybrid default (local form offered), so an IdP
    // misconfiguration can never hide the break-glass admin route. The server still
    // enforces the policy after credential verification (PSLoginServlet).
    boolean ssoOnly = false;
    boolean breakGlassAdminAvailable = true;
    try {
        IPSSsoLoginPolicyService ssoPolicy = PSAuthServiceLocator.getSsoLoginPolicyService();
        PSSsoLocalLoginPolicy localPolicy = ssoPolicy.publicLoginPolicy();
        if (localPolicy != null) {
            ssoOnly = localPolicy.ssoOnly();
            breakGlassAdminAvailable = localPolicy.breakGlassAdminAllowed();
        }
    } catch (Exception ignored) {
        // Hybrid default stands.
    }
    boolean breakGlassRoute = "1".equals(request.getParameter("percBreakGlass"));
%>
<!DOCTYPE html>
<html lang="<%= locale %>" dir="<%= textDir %>">
<head>
    <meta charset="UTF-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1"/>
    <title>Percussion CMS — Sign in</title>
    <meta name="_csrf_header" content="<csrf:tokenname/>"/>
    <meta name="_csrf" content="<csrf:tokenvalue/>"/>
    <script src="/JavaScriptServlet"></script>
    <%-- TMX catalog for React message() (required for login form chrome) --%>
    <script src="<%= request.getContextPath() %>/tmx/tmx.jsp?mode=js&amp;prefix=perc.ui.&amp;sys_lang=<%= locale %>"></script>
    <%-- Stable CSS entry (Vite cssCodeSplit:false). JS also injects if this is missing. --%>
    <link rel="stylesheet" href="/cm/modern/assets/perc-modern-ui.css"/>
    <script type="module" src="/cm/modern/assets/perc-modern-ui.js"></script>
    <style>
        html, body { margin: 0; padding: 0; }
        /* Defensive: if CSS fails to load, logo must not paint at intrinsic 1477×720 */
        img[data-testid="perc-login-logo"],
        img[data-testid="perc-brand-logo"] {
            max-height: 48px;
            max-width: 220px;
            width: auto;
            height: auto;
            object-fit: contain;
        }
        img[data-testid="perc-brand-logo"] {
            max-height: 32px;
            max-width: 160px;
        }
    </style>
</head>
<body>
<%-- Hidden holder for CSRF tags (merged into bootstrap before React mounts). --%>
<div id="perc-csrf-holder"
     data-csrf-name="<csrf:tokenname/>"
     data-csrf-value="<csrf:tokenvalue/>"
     hidden
     aria-hidden="true"></div>
<script type="application/json" id="perc-login-bootstrap">{
  "locales":<%= localesJson.toString() %>,
  "selectedLocale":<%= jsonString(locale) %>,
  "username":<%= jsonString(username) %>,
  "error":<%= error == null || error.isEmpty() ? "null" : jsonString(error) %>,
  "autocomplete":<%= jsonString(autocomplete) %>,
  "defaultRedirect":<%= jsonString(defaultRedirect) %>,
  "csrfTokenName":"OWASP_CSRFTOKEN",
  "csrfTokenValue":"",
  "authCsrfToken":<%= jsonString(authCsrfToken) %>,
  "formAction":"login",
  "ssoOnly":<%= ssoOnly %>,
  "breakGlassAdminAvailable":<%= breakGlassAdminAvailable %>,
  "breakGlassRoute":<%= breakGlassRoute %>,
  "localeFormat":<%= formatJson.toString() %>
}</script>
<div id="perc-login-root" data-testid="perc-login-root"></div>
<script>
    (function () {
        try {
            var holder = document.getElementById("perc-csrf-holder");
            var bootEl = document.getElementById("perc-login-bootstrap");
            if (!holder || !bootEl || !bootEl.textContent) return;
            var data = JSON.parse(bootEl.textContent);
            var name = holder.getAttribute("data-csrf-name") || "OWASP_CSRFTOKEN";
            var value = holder.getAttribute("data-csrf-value") || "";
            data.csrfTokenName = name;
            if (value) {
                data.csrfTokenValue = value;
            } else if (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) {
                data.csrfTokenValue = window.OWASP_CSRFTOKEN.token;
            }
            bootEl.textContent = JSON.stringify(data);
        } catch (e) {
            console.error("[rxlogin] CSRF bootstrap merge failed", e);
        }
    })();
</script>
</body>
</html>
