import { createHash } from "node:crypto"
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
  constructor(private readonly dataDir: string, readonly workspaceRoot: string = join(dataDir,"workspaces")) {
    mkdirSync(join(dataDir, "assets"), { recursive: true })
    mkdirSync(join(dataDir, "artifacts"), { recursive: true })
    mkdirSync(workspaceRoot, { recursive: true })
  }

  saveEvidence(trialId: string, bytes: Uint8Array, mime: string): string {
    const hash = createHash("sha256").update(bytes).digest("hex")
    const dir = join(this.dataDir, "evidence", trialId)
    mkdirSync(dir, {recursive: true})
    writeFileSync(join(dir, hash), bytes)
    writeFileSync(join(dir, hash + ".json"), JSON.stringify({mime}))
    return `/api/trials/${trialId}/evidence/${hash}`
  }

  readEvidence(trialId: string, hash: string): {bytes: Uint8Array; mime: string} | null {
    if (!/^[a-zA-Z0-9_-]+$/.test(trialId) || !/^[a-f0-9]{64}$/.test(hash)) return null
    const file = join(this.dataDir, "evidence", trialId, hash)
    if (!existsSync(file)) return null
    return {bytes: readFileSync(file), mime: JSON.parse(readFileSync(file + ".json", "utf8")).mime}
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
    return join(this.workspaceRoot, trialId)
  }
}
