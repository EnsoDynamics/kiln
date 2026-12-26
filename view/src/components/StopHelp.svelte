<script lang="ts">
  // What to try when Kiln keeps failing to read the Claude Code account, closed until asked for: there
  // is nothing to finish by hand (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-05).
  import TerminalCommand from "./TerminalCommand.svelte";
</script>

<details class="help" data-account-help>
  <summary>Still stuck? Three things to try</summary>
  <ol>
    <li><strong>See if Claude Code answers</strong><p>Run this in a terminal. If it takes more than a second or two, close some heavy work and press Check again.</p><TerminalCommand command="claude --version" /></li>
    <li><strong>See who is signed in</strong><p>Kiln needs a Pro or Max plan. To sign in again, run <span class="mono">claude auth login</span>.</p><TerminalCommand command="claude auth status" /></li>
    <li><strong>Restart Kiln</strong><p>Press Exit Kiln, then start it again the way you did before. The run picks up where it stopped.</p></li>
  </ol>
</details>

<style>
  .help { font-size: 14px; color: var(--muted); }
  summary { cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
  ol { margin: 12px 0 0; padding-left: 1.4em; display: flex; flex-direction: column; gap: 14px; }
  li { min-width: 0; }
  strong { font-weight: 600; color: var(--text); }
  p { margin: 2px 0 8px; line-height: 1.55; }
</style>
