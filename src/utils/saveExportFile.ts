import { Capacitor } from '@capacitor/core';

export type NativeSaveDirectory = 'Documents' | 'Cache' | 'Data';

export interface SaveTextFileOptions {
  filename: string;
  content: string;
  mimeType?: string;
  shareTitle?: string;
  shareText?: string;
  shareDialogTitle?: string;
}

export interface SaveTextFileResult {
  method: 'native' | 'web';
  filename: string;
  directory?: NativeSaveDirectory;
  uri?: string;
  shareOpened?: boolean;
  shareCancelled?: boolean;
}

/**
 * Wraps a filename or Latin token with Unicode Left-to-Right Isolate (LRI..PDI)
 * so filenames render strictly LTR even inside Persian (RTL) toast sentences.
 */
export function isolateLtr(text: string): string {
  return `\u2066${text}\u2069`;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err;
  return 'Unknown error';
}

function isShareCancellation(err: unknown): boolean {
  const msg = getErrorMessage(err);
  return /cancel|dismiss|abort|closed by user/i.test(msg);
}

/**
 * Saves an exported text file (.awl, .json, etc.) on either Capacitor native (Android/iOS)
 * or web browsers:
 * - Native: writes via @capacitor/filesystem (Documents -> fallback Cache -> fallback Data),
 *   then opens @capacitor/share so the user can save to Files or send via Telegram/apps.
 *   User dismissing the share sheet is treated as success (file is already saved).
 * - Web: triggers Blob + <a download> and revokes the object URL after a short delay.
 * Throws a clear Error on failure — never fails silently.
 */
export async function saveTextFile(
  options: SaveTextFileOptions
): Promise<SaveTextFileResult> {
  const { filename, content, mimeType, shareTitle, shareText, shareDialogTitle } = options;

  if (Capacitor.isNativePlatform()) {
    let fsModule: typeof import('@capacitor/filesystem');
    try {
      fsModule = await import('@capacitor/filesystem');
    } catch (err) {
      throw new Error(
        `Filesystem plugin unavailable in this build (${getErrorMessage(err)})`
      );
    }

    const { Filesystem, Directory, Encoding } = fsModule;
    if (!Filesystem || typeof Filesystem.writeFile !== 'function') {
      throw new Error('Filesystem plugin is not initialized in this app build.');
    }

    const candidates: Array<{ label: NativeSaveDirectory; dir: typeof Directory[keyof typeof Directory] }> = [
      { label: 'Documents', dir: Directory.Documents },
      { label: 'Cache', dir: Directory.Cache },
      { label: 'Data', dir: Directory.Data },
    ];

    let usedDirectory: NativeSaveDirectory | undefined;
    let savedUri: string | undefined;
    let lastWriteError: unknown = null;

    for (const candidate of candidates) {
      try {
        const writeRes = await Filesystem.writeFile({
          path: filename,
          data: content,
          directory: candidate.dir,
          encoding: Encoding.UTF8,
          recursive: true,
        });
        usedDirectory = candidate.label;
        savedUri = writeRes.uri;
        if (!savedUri && typeof Filesystem.getUri === 'function') {
          try {
            const uriRes = await Filesystem.getUri({
              path: filename,
              directory: candidate.dir,
            });
            savedUri = uriRes.uri;
          } catch {
            // Keep writeRes.uri even if getUri fails
          }
        }
        break;
      } catch (err) {
        lastWriteError = err;
      }
    }

    if (!usedDirectory) {
      throw new Error(
        `Could not write file to device storage (${getErrorMessage(lastWriteError)})`
      );
    }

    let shareOpened = false;
    let shareCancelled = false;

    if (savedUri) {
      try {
        const shareModule = await import('@capacitor/share');
        const Share = shareModule?.Share;
        if (Share && typeof Share.share === 'function') {
          await Share.share({
            title: shareTitle || filename,
            text: shareText || filename,
            url: savedUri,
            dialogTitle: shareDialogTitle || shareTitle || filename,
          });
          shareOpened = true;
        }
      } catch (err) {
        if (isShareCancellation(err)) {
          shareOpened = true;
          shareCancelled = true;
        } else {
          // File is already saved even if the share plugin is missing or unavailable
          shareOpened = false;
        }
      }
    }

    return {
      method: 'native',
      filename,
      directory: usedDirectory,
      uri: savedUri,
      shareOpened,
      shareCancelled,
    };
  }

  // Web browser preview / desktop download path
  try {
    const blob = new Blob([content], {
      type: mimeType || 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.className = 'hidden';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);

    return {
      method: 'web',
      filename,
    };
  } catch (err) {
    throw new Error(`Browser download failed (${getErrorMessage(err)})`);
  }
}
