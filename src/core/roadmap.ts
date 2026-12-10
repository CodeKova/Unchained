import fs from 'node:fs';
import path from 'node:path';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function formatArchiveDate(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function matchesChangeBullet(line: string, changeId: string): boolean {
  const escaped = escapeRegExp(changeId);
  const bulletRe = new RegExp(
    `^\\s*[-*]\\s+(?:\\[[ xX]\\]\\s+)?\`?${escaped}\`?(?:\\s|$|[(:—-])`,
  );
  return bulletRe.test(line);
}

export function syncRoadmapContent(
  content: string,
  changeId: string,
  archiveDate: string,
): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const hadTrailingNewline = content.endsWith('\n');
  const rawLines = content.split(/\r?\n/);
  if (hadTrailingNewline && rawLines[rawLines.length - 1] === '') {
    rawLines.pop();
  }

  const removableSectionRe = /^##\s+(?:Active Increment|Next Increment)\b/i;
  const completedSectionRe = /^##\s+Completed\b/i;
  const anyH2Re = /^##\s+/;

  const filteredLines: string[] = [];
  let inRemovableSection = false;
  let completedHeadingIdx = -1;
  let completedAlreadyHasEntry = false;
  let inCompletedSection = false;

  for (const line of rawLines) {
    if (anyH2Re.test(line)) {
      inRemovableSection = removableSectionRe.test(line);
      inCompletedSection = completedSectionRe.test(line);
      if (inCompletedSection && completedHeadingIdx === -1) {
        completedHeadingIdx = filteredLines.length;
      }
      filteredLines.push(line);
      continue;
    }

    if (inRemovableSection && matchesChangeBullet(line, changeId)) {
      continue;
    }

    if (inCompletedSection && matchesChangeBullet(line, changeId)) {
      completedAlreadyHasEntry = true;
    }

    filteredLines.push(line);
  }

  const completedEntry = `- [x] ${changeId} (archived ${archiveDate})`;

  if (!completedAlreadyHasEntry) {
    if (completedHeadingIdx !== -1) {
      // Find end of Completed section (before next ## heading or EOF)
      let sectionEnd = filteredLines.length;
      for (let i = completedHeadingIdx + 1; i < filteredLines.length; i += 1) {
        const candidate = filteredLines[i];
        if (candidate !== undefined && anyH2Re.test(candidate)) {
          sectionEnd = i;
          break;
        }
      }
      // Insert before trailing blank lines of the Completed section
      let insertAt = sectionEnd;
      while (insertAt > completedHeadingIdx + 1) {
        const prev = filteredLines[insertAt - 1];
        if (prev !== undefined && prev.trim() === '') {
          insertAt -= 1;
        } else {
          break;
        }
      }
      filteredLines.splice(insertAt, 0, completedEntry);
    } else {
      if (filteredLines.length > 0 && filteredLines[filteredLines.length - 1]?.trim() !== '') {
        filteredLines.push('');
      }
      filteredLines.push('## Completed', '', completedEntry);
    }
  }

  const joined = filteredLines.join(eol);
  return hadTrailingNewline || content.length === 0 ? `${joined}${eol}` : joined;
}

export interface RoadmapSyncResult {
  roadmapPath: string;
  updated: boolean;
  created: boolean;
}

export function syncRoadmapFile(
  roadmapPath: string,
  changeId: string,
  archiveDate: string,
): RoadmapSyncResult {
  if (!fs.existsSync(roadmapPath)) {
    fs.mkdirSync(path.dirname(roadmapPath), { recursive: true });
    const initial = `# Roadmap\n\n## Completed\n\n- [x] ${changeId} (archived ${archiveDate})\n`;
    fs.writeFileSync(roadmapPath, initial, 'utf8');
    return { roadmapPath, updated: true, created: true };
  }

  const before = fs.readFileSync(roadmapPath, 'utf8');
  const after = syncRoadmapContent(before, changeId, archiveDate);
  if (after !== before) {
    fs.writeFileSync(roadmapPath, after, 'utf8');
    return { roadmapPath, updated: true, created: false };
  }
  return { roadmapPath, updated: false, created: false };
}
