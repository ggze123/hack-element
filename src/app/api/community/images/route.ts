import { NextResponse } from "next/server";
import {
  failJson,
  NO_STORE_HEADERS,
  readCommunityJsonBody,
  requireCommunityAdmin,
} from "@/lib/server/communityAuth";
import {
  deleteCommunityImages,
  isValidCommunityImagePath,
  MAX_COMMUNITY_IMAGE_BYTES,
  uploadCommunityImage,
} from "@/lib/server/communityImageStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const authErr = await requireCommunityAdmin(req);
  if (authErr) return authErr;

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return failJson(400, "รูปแบบการอัปโหลดรูปไม่ถูกต้อง");
  }

  const file = formData.get("file");
  if (!file || typeof (file as Blob).arrayBuffer !== "function") {
    return failJson(400, "ยังไม่ได้เลือกไฟล์รูปภาพ");
  }
  const blob = file as Blob;
  if (blob.size > MAX_COMMUNITY_IMAGE_BYTES) {
    return failJson(413, "ไฟล์รูปใหญ่เกิน 1.5 MB กรุณาลองเลือกรูปอื่นหรือย่อขนาดลง");
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const uploaded = await uploadCommunityImage(bytes);
  if (!uploaded.ok) {
    return failJson(uploaded.status, uploaded.messageTh);
  }

  return NextResponse.json(
    { ok: true, image: uploaded.image },
    { headers: NO_STORE_HEADERS }
  );
}

export async function DELETE(req: Request) {
  const body = await readCommunityJsonBody(req);
  if (!body) return failJson(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง");
  const authErr = await requireCommunityAdmin(req, body);
  if (authErr) return authErr;

  const path = typeof body.path === "string" ? body.path.trim() : "";
  if (!isValidCommunityImagePath(path)) {
    return failJson(400, "path รูปภาพไม่ถูกต้อง");
  }

  await deleteCommunityImages([path]);
  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}
