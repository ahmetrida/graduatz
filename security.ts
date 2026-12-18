import { readFileSync } from "node:fs";

// Apply to static responses. Test the same policy on the local production preview.
export const headers = {
  "Content-Security-Policy": [
    "default-src 'none'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'",
    "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
    "img-src 'self' data: blob:", "media-src 'self' data:", "worker-src 'self'",
    "connect-src 'self'", "form-action 'none'",
  ].join("; "),
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

export function staticFiles() {
  const files = new Map<string, string>();
  files.set("_headers", "/*\n" + Object.entries(headers).map(([k, v]) => "  " + k + ": " + v).join("\n") + "\n");
  const notices = [
    "© 2026 Ahmet Rida. Source code: UNLICENSED. Original branding and artwork: All Rights Reserved. Third-party assets retain their original licences.",
    "Google Sans subset. Copyright 2025 The Google Sans Project Authors (github.com/googlefonts/googlesans)",
    "Google Sans Flex subset. Copyright 2015 Google LLC. All Rights Reserved.",
    "Disposable email domain list. disposable-email-domains/disposable-email-domains (CC0).",
    ...["Fonts/Google-Sans/OFL.txt", "Fonts/Google-Sans-Flex/OFL.txt",
      ...["react", "react-dom", "scheduler", "zod"].map(name => "node_modules/" + name + "/LICENSE"),
    ].map(path => path + "\n" + readFileSync(path, "utf8")),
  ];
  files.set("notices.txt", notices.join("\n\n"));
  return files;
}
