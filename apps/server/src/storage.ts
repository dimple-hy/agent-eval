import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { ArtifactBlob } from "@octoagent-eval/protocol"

/**
 * 本地文件存储(内容寻址):
 *   data/assets/<sha256>            输入附件
 *   data/artifacts/<trialId>/<sha256>  执行产物
 *   data/workspaces/<trialId>/       执行工作空间
 */
export class ArtifactStore {
  constructor(private readonly dataDir: string) {
    mkdirSync(join(dataDir, "assets"), { recursive: true })
    mkdirSync(join(dataDir, "artifacts"), { recursive: true })
    mkdirSync(join(dataDir, "workspaces"), { recursive: true })
  }

  assetPath(sha256: string): string {
    return join(this.dataDir, "assets", sha256)
  }

  writeAsset(sha256: string, bytes: Uint8Array): void {
    writeFileSync(this.assetPath(sha256), bytes)
  }

  readAsset(sha256: string): Uint8Array | null {
    const p = this.assetPath(sha256)
    if (!existsSync(p)) return null
    return new Uint8Array(readFileSync(p))
  }

  artifactPath(trialId: string, sha256: string): string {
    return join(this.dataDir, "artifacts", trialId, sha256)
  }

  writeArtifactBlobs(trialId: string, blobs: ArtifactBlob[]): void {
    for (const b of blobs) {
      const p = this.artifactPath(trialId, b.artifact.sha256)
      if (existsSync(p)) continue
      mkdirSync(p.slice(0, p.lastIndexOf("/")), { recursive: true })
      writeFileSync(p, b.bytes)
    }
  }

  readArtifactBytes(trialId: string, sha256: string): Uint8Array | null {
    const p = this.artifactPath(trialId, sha256)
    if (!existsSync(p)) return null
    return new Uint8Array(readFileSync(p))
  }

  deleteTrialArtifacts(trialId: string): void {
    rmSync(join(this.dataDir, "artifacts", trialId), { recursive: true, force: true })
  }

  workspaceDir(trialId: string): string {
    return join(this.dataDir, "workspaces", trialId)
  }
}
