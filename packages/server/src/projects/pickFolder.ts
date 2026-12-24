import { spawn } from 'node:child_process';
import { resolve as fullPath } from 'node:path';

type Command = [file: string, args: string[]];

// The dialog is shown on top of the browser, or the person would not see it.
const WINDOWS = `
Add-Type -AssemblyName System.Windows.Forms
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0 }
$owner.Show()
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog -Property @{ Description = 'Choose a project folder'; ShowNewFolderButton = $false }
if ($dialog.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write($dialog.SelectedPath) }
$owner.Close()
`;

export function dialogCommand(platform: NodeJS.Platform): Command | null {
  if (platform === 'win32')
    return ['powershell.exe', ['-NoProfile', '-STA', '-NonInteractive', '-Command', WINDOWS]];
  if (platform === 'darwin')
    return [
      'osascript',
      ['-e', 'POSIX path of (choose folder with prompt "Choose a project folder")'],
    ];
  if (platform === 'linux')
    return ['zenity', ['--file-selection', '--directory', '--title=Choose a project folder']];
  return null;
}

let open = false;

/**
 * Shows the system's own folder dialog and gives the chosen path, or null when it was closed.
 * The system dialog is used so the server never has to list the person's folders for a web page.
 */
export async function pickFolder(
  command = dialogCommand(process.platform),
): Promise<string | null> {
  if (!command) throw new Error('This system has no folder dialog. Type the path instead.');
  if (open) throw new Error('The folder dialog is already open. Look for it behind this window.');
  open = true;
  try {
    return await new Promise<string | null>((resolve, reject) => {
      const child = spawn(command[0], command[1], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'], // nobody reads more, and a full pipe would block it
      });
      let out = '';
      child.stdout.setEncoding('utf8').on('data', (text: string) => (out += text));
      child.on('error', () =>
        reject(new Error('The folder dialog could not be opened. Type the path instead.')),
      );
      // Closing the dialog is not an error: it ends with no path.
      child.on('close', (code) => {
        const path = out.replace(/\r?\n$/, '');
        if (path) resolve(fullPath(path));
        // On Windows a closed dialog ends well too, so this is a real failure.
        else if (code !== 0 && process.platform === 'win32')
          reject(new Error('The folder dialog could not be opened. Type the path instead.'));
        else resolve(null);
      });
    });
  } finally {
    open = false;
  }
}
