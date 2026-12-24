const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,8}$/;

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function extractRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Support pasting a full invite URL or query string
  if (trimmed.includes('?') || trimmed.includes('://') || trimmed.includes('/')) {
    try {
      const parsed = new URL(
        trimmed.startsWith('http://') || trimmed.startsWith('https://')
          ? trimmed
          : `https://local.invalid/${trimmed.replace(/^\/+/, '')}`,
      );
      const param = parsed.searchParams.get('join') ?? parsed.searchParams.get('room');
      if (param) {
        return normalizeRoomCode(param);
      }
    } catch {
      const match = trimmed.match(/[?&](?:join|room)=([A-Za-z0-9]+)/i);
      if (match?.[1]) {
        return normalizeRoomCode(match[1]);
      }
    }
  }

  return normalizeRoomCode(trimmed);
}

export function buildRoomInviteUrl(code: string): string {
  const clean = normalizeRoomCode(code);
  const url = new URL(window.location.origin);
  url.searchParams.set('join', clean);
  return url.toString();
}

export function getPendingJoinCodeFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('join') ?? params.get('room');
    if (!raw) return null;
    const clean = normalizeRoomCode(raw);
    return ROOM_CODE_PATTERN.test(clean) ? clean : null;
  } catch {
    return null;
  }
}

export function clearJoinCodeFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('join') && !url.searchParams.has('room')) return;
    url.searchParams.delete('join');
    url.searchParams.delete('room');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // ignore history errors
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function shareRoomInvite(
  code: string,
  gameName: string,
): Promise<'shared' | 'copied' | 'failed'> {
  const url = buildRoomInviteUrl(code);
  const text = `Join my ${gameName} room on MiniVerse!`;

  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `${gameName} — MiniVerse`,
        text,
        url,
      });
      return 'shared';
    } catch (err) {
      // User dismissed native share sheet — do not treat as failure
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'shared';
      }
      // Fall through to copy on unsupported/blocked share contexts
    }
  }

  const copied = await copyTextToClipboard(url);
  return copied ? 'copied' : 'failed';
}
