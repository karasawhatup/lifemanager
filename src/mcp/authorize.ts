import "@fontsource/outfit/400.css";
import "@fontsource/outfit/500.css";
import "../styles.css";
import "./styles.css";
import { readConfig } from "../config";
import {
  authorizeErrorMessage,
  authorizeQueryProblem,
  defaultTokenLabel,
  isRetryableAuthorizeError,
  mcpResourceFromConfig,
  parseAuthorizeQuery,
} from "./oauth-params";

const query = parseAuthorizeQuery(location.search);
const resource = mcpResourceFromConfig(readConfig().url);
const problem = authorizeQueryProblem(query, resource);
const retryError = query.error && isRetryableAuthorizeError(query.error) ? authorizeErrorMessage(query.error) : "";

const errorEl = document.getElementById("error");
const form = document.getElementById("authorize-form") as HTMLFormElement | null;
const blocked = document.getElementById("blocked");

if (problem) {
  if (errorEl) {
    errorEl.hidden = false;
    errorEl.textContent = problem;
  }
  if (form) form.hidden = true;
  if (blocked) blocked.hidden = false;
} else if (form) {
  if (retryError && errorEl) {
    errorEl.hidden = false;
    errorEl.textContent = retryError;
  }
  form.hidden = false;
  form.action = `${resource}/oauth/authorize`;
  setValue("client_id", query.clientId);
  setValue("redirect_uri", query.redirectUri);
  setValue("code_challenge", query.challenge);
  setValue("code_challenge_method", "S256");
  setValue("response_type", "code");
  setValue("state", query.state);
  setValue("scope", query.scope);
  setValue("resource", resource);
  const label = document.getElementById("label") as HTMLInputElement | null;
  if (label && !label.value) label.value = defaultTokenLabel(query.redirectUri);
  const scope = document.getElementById("chosen_scope") as HTMLSelectElement | null;
  if (scope) {
    scope.replaceChildren(
      ...query.scopes.map((item) => {
        const option = document.createElement("option");
        option.value = item;
        option.textContent = item === "read" ? "読むだけ" : "読み書き";
        option.selected = item === "read" || query.scopes.length === 1;
        return option;
      }),
    );
  }
}

function setValue(id: string, value: string): void {
  const input = document.getElementById(id) as HTMLInputElement | null;
  if (input) input.value = value;
}
