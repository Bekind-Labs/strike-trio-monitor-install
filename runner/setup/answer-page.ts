// A page that answers one press on the setup page, with the way back to setup (#200040228). section names the column it
// sits in (remote, projects) — a press under REMOTE, or under PROJECTS (#200040235). Its body comes in escaped.
import { STYLE } from "./style.ts";

export const answerPage = (title: string, label: string, body: string, back: string, section = "remote") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Strike Trio Monitor — ${title}</title>
${STYLE}
</head>
<body class="setup everyday">
<section class="group row">
<span class="label row-label">${label}</span>
<div class="column ${section}">
${body}
<a class="text-button" href="${back}">BACK TO SETUP</a>
</div>
</section>
</body>
</html>`;
