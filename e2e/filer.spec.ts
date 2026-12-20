// The editor the Files and LaTeX apps build on (this library's panel: lighthouse_fileedit/panel/), as the test app Filer
// has it, alone (tests/filer/), on a dashboard of Lighthouse's test harness (playwright.config.ts). Its header is drawn
// again every few seconds (editor.js's ED_TICK) and at each edit, and its file tree as each listing comes in: a control
// of either pressed still takes the click at its release, drawn again in between -- here at the press itself, every
// time.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Page } from "@playwright/test";
import { appFrame, expect, openApp, test } from "./lighthouse/test";
import { CODEX, GATHERER, NOW, openActor } from "./lighthouse/home";

const CODEX_CHANNEL = "019a1f2b-3c4d-7e5f-8a9b-0c1d2e3f4a5b";
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#3a7"/></svg>\n';

/** A folder of the test's own holding `files`, opened in Filer in the Codex actor's task, above it -- each file changed
 * by the Codex actor a minute ago, as its folder's listings say (the actors' changes, as ag's hook records them). */
async function openFiler(page: Page, files: Record<string, string>) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lighthouse-filer-")));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); // ("sub/name": in a folder of its own)
    fs.writeFileSync(path.join(dir, name), text);
  }
  await page.route("**/api/edit/list*", async (route) => {
    const got = (await (await route.fetch()).json()) as { entries: { name: string; writers?: object[] }[] };
    for (const e of got.entries)
      if (e.name in files) e.writers = [{ gatherer: GATHERER, channel: CODEX_CHANNEL, at: NOW - 60, how: "modified" }];
    await route.fulfill({ json: got });
  });
  // opened, and its agent put with it in its task (Lighthouse's openApp: an app opened for an agent is only opened)
  const opened = await openApp(page, { data: { app: "filer", gatherer: GATHERER, folder: dir, channel: CODEX_CHANNEL } });
  expect(opened.ok()).toBe(true);
  await openActor(page, CODEX); // its task's app opened with it
  const pane = page.locator("#top-row > .app-pane[data-app=filer]").filter({ visible: true });
  await expect(pane).toHaveCount(1);
  return { dir, panel: pane.frameLocator("iframe") };
}

/** From now on each press in the panel's header draws the header again (edHead) before anything else has it -> how
 * many presses there have been since. */
async function drawnAgainOnPress(page: Page): Promise<() => Promise<number>> {
  const frame = appFrame(page, "filer")!;
  await frame.evaluate(async (module) => {
    const { edHead } = (await import(module)) as { edHead: () => void };
    const w = window as unknown as { pressed: number };
    w.pressed = 0;
    document.querySelector(".ed-head")!.addEventListener(
      "mousedown",
      () => {
        w.pressed++;
        edHead();
      },
      true,
    );
  }, "/api/fileedit/editor.js"); // the panel's code, as its backend serves it
  return () => frame.evaluate(() => (window as unknown as { pressed: number }).pressed);
}

test("each control of the editor's header takes its click though the header is drawn again between press and release", async ({
  page,
}) => {
  const { dir, panel } = await openFiler(page, { "notes.txt": "first line\n", "dot.svg": SVG });
  const head = panel.locator(".ed-head");
  const status = head.locator(".ed-status");
  await panel.locator(".ed-row", { hasText: "notes.txt" }).click();
  await expect(panel.locator(".cm-content")).toContainText("first line");
  await expect(status).toHaveText("Saved");
  const presses = await drawnAgainOnPress(page);

  // the whole Editor's: Wrap long lines, Auto-save (a box in its label)
  const wrap = head.getByRole("button", { name: "Wrap long lines" });
  await expect(wrap).toHaveAttribute("aria-pressed", "true");
  await wrap.click();
  await expect(wrap).toHaveAttribute("aria-pressed", "false");
  await expect(panel.locator(".ed-body")).not.toHaveClass(/\bwrap\b/);
  const auto = head.getByRole("checkbox", { name: "Auto-save" });
  await expect(auto).toBeChecked();
  await auto.click();
  await expect(auto).not.toBeChecked();
  // the actor that changed the file: what it changed listed beside it, by its Changes (in the actors' part)
  const changes = head.locator(".ed-writers").getByRole("button", { name: "Changes", exact: true });
  await changes.click();
  await expect(changes).toHaveAttribute("aria-pressed", "true");
  await expect(panel.locator(".ed-changes")).toBeVisible();
  await changes.click();
  await expect(changes).toHaveAttribute("aria-pressed", "false");
  await expect(panel.locator(".ed-changes")).toBeHidden();
  expect(await presses()).toBe(4);

  // the file's: Save, what was typed written; the lines typed the conflict zone, cleared by its Clear
  await panel.locator(".cm-line").first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" and more");
  await expect(status).toHaveText("Unsaved");
  await head.getByRole("button", { name: "Save", exact: true }).click();
  await expect(status).toHaveText("Saved");
  expect(fs.readFileSync(path.join(dir, "notes.txt"), "utf8")).toBe("first line and more\n");
  const zone = head.locator(".ed-zone-chip");
  await expect(zone).toBeVisible();
  await zone.getByRole("button", { name: "Clear" }).click();
  await expect(zone).toHaveCount(0);
  // changed on disk: marked where it landed, the marks cleared by the ×
  fs.writeFileSync(path.join(dir, "notes.txt"), "first line and more\nwritten outside\n");
  await expect(panel.locator(".cm-content")).toContainText("written outside", { timeout: 10_000 });
  const unmark = head.getByRole("button", { name: "Clear change highlights" });
  await unmark.click();
  await expect(unmark).toHaveCount(0);
  expect(await presses()).toBe(7);

  // a file shown, not edited: an SVG's Edit opens its text, and View shows it again
  await panel.locator(".ed-row", { hasText: "dot.svg" }).click();
  await expect(panel.locator(".ev-img img")).toBeVisible();
  await head.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(panel.locator(".cm-content")).toContainText("<svg");
  await head.getByRole("button", { name: "View", exact: true }).click();
  await expect(panel.locator(".ev-img img")).toBeVisible();
  expect(await presses()).toBe(9);
});

test("lines typed here and rewritten on disk are held in a box, and its rewrite accepted, the rest merged in", async ({
  page,
}) => {
  // the file's live document is its backend's (lighthouse_fileedit's livedocs.py): opened over the panel's stream from it,
  // what is typed sent to it, the change on disk merged there and sent back -- the lines typed, the conflict zone's
  const { dir, panel } = await openFiler(page, { "notes.txt": "first line\nsecond line\n" });
  const file = path.join(dir, "notes.txt");
  await panel.locator(".ed-row", { hasText: "notes.txt" }).click();
  await expect(panel.locator(".cm-content")).toContainText("second line");
  await panel.locator(".cm-line").first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" typed");
  await expect.poll(() => fs.readFileSync(file, "utf8")).toBe("first line typed\nsecond line\n"); // auto-saved
  fs.writeFileSync(file, "first line typed, rewritten\nsecond line\nthird line\n");
  const box = panel.locator(".ed-cf");
  await expect(box).toContainText(/rewrote lines you edited|Lines you edited were rewritten on disk/, { timeout: 10_000 });
  await expect(panel.locator(".cm-content")).toContainText("third line"); // its other line: merged in
  await expect(panel.locator(".cm-line").first()).toHaveText("first line typed"); // the lines typed: kept
  await box.getByRole("button", { name: /Accept (its|their) rewrite/ }).click();
  await expect(box).toHaveCount(0);
  await expect(panel.locator(".cm-line").first()).toHaveText("first line typed, rewritten");
  await expect(panel.locator(".ed-head .ed-status")).toHaveText("Saved");
  expect(fs.readFileSync(file, "utf8")).toBe("first line typed, rewritten\nsecond line\nthird line\n");
});

test("the conflict zone's lines stay tinted while keys come in faster than its backend answers", async ({ page }) => {
  // its backend slow to take each burst of keys (as on a busy machine): the zone it answers with is in its places in
  // the file -- the keys typed since not in it -- and drawn in the page's, a line after them was left untinted (a dark
  // line flashing in the blue) until the next answer
  await page.route("**/api/edit/update*", async (route) => {
    await new Promise((r) => setTimeout(r, 300));
    await route.continue();
  });
  const lines = ["one", "two", "three", "four", "five", "six", "seven", "eight"];
  const { panel } = await openFiler(page, { "notes.txt": lines.join("\n") + "\n" });
  await panel.locator(".ed-row", { hasText: "notes.txt" }).click();
  await expect(panel.locator(".cm-content")).toContainText("eight");
  const line = (n: number) => panel.locator(".cm-content .cm-line").nth(n - 1);
  for (const n of [3, 5, 7]) {
    // edited at their start: the zone a few letters into each
    await line(n).click();
    await page.keyboard.press("Home");
    await page.keyboard.type("ab ");
  }
  const zoned = panel.locator(".cm-content .cm-line.ed-zone");
  await expect(zoned).toHaveCount(3);
  await expect(zoned).toHaveText(["ab three", "ab five", "ab seven"]);
  await expect(panel.locator(".ed-head .ed-zone-chip")).toBeVisible();

  // every frame from now on: a line edited ("ab ...") drawn without the zone's tint
  const frame = appFrame(page, "filer")!;
  await frame.evaluate(() => {
    const w = window as unknown as { untinted: string[] };
    w.untinted = [];
    const look = () => {
      for (const l of document.querySelectorAll(".cm-content .cm-line"))
        if (/^ab /.test(l.textContent || "") && !l.classList.contains("ed-zone")) w.untinted.push(l.textContent || "");
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await line(2).click();
  await page.keyboard.press("Home");
  await page.keyboard.type("typed fast before the second line, ", { delay: 15 });
  await page.keyboard.press("Enter");
  await page.keyboard.type("and a line of its own", { delay: 15 });
  // the backend caught up: the zone drawn from its answer, the lines typed in it
  await expect(zoned).toHaveText(
    ["typed fast before the second line, ", "and a line of its owntwo", "ab three", "ab five", "ab seven"],
    { timeout: 10_000 },
  );
  expect(await frame.evaluate(() => (window as unknown as { untinted: string[] }).untinted)).toEqual([]);
});

/** From now on each press in the panel's file tree draws the tree again (edTree, as a listing come in does, whatever it
 * shows) before anything else has it -> how many presses there have been since. */
async function treeDrawnAgainOnPress(page: Page): Promise<() => Promise<number>> {
  const frame = appFrame(page, "filer")!;
  await frame.evaluate(async (module) => {
    const { edTree } = (await import(module)) as { edTree: () => void };
    const w = window as unknown as { treePressed: number; ed: { treeSig: string } };
    w.treePressed = 0;
    document.querySelector(".ed-rows")!.addEventListener(
      "mousedown",
      () => {
        w.treePressed++;
        w.ed.treeSig = ""; // (drawn as one whose listing changed is)
        edTree();
      },
      true,
    );
  }, "/api/fileedit/editor-tree.js"); // the panel's code, as its backend serves it
  return () => frame.evaluate(() => (window as unknown as { treePressed: number }).treePressed);
}

test("each row of the file tree takes its click though the tree is drawn again between press and release", async ({
  page,
}) => {
  const { panel } = await openFiler(page, { "notes.txt": "first line\n", "dot.svg": SVG, "sub/inner.txt": "inside\n" });
  const row = (name: string) => panel.locator(".ed-row", { hasText: name });
  await expect(row("sub")).toHaveCount(1);
  const presses = await treeDrawnAgainOnPress(page);
  await row("notes.txt").click(); // a file: opened
  await expect(panel.locator(".ed-head .ed-path")).toContainText("notes.txt");
  await expect(panel.locator(".cm-content")).toContainText("first line");
  await row("sub").click(); // a folder: opened, its files listed under it
  await expect(row("sub")).toHaveAttribute("aria-expanded", "true");
  await row("inner.txt").click();
  await expect(panel.locator(".cm-content")).toContainText("inside");
  await row("dot.svg").click(); // a file shown, not edited
  await expect(panel.locator(".ev-img img")).toBeVisible();
  expect(await presses()).toBe(4);
});
