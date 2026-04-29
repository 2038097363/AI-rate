import { jsonError, requireCurrentUser } from "@/lib/http";
import { parseDocumentFile } from "@/lib/document-parser";

export const runtime = "nodejs";

const MAX_FILE_BYTES = 15 * 1024 * 1024;

export async function POST(request: Request) {
  const { user, response } = await requireCurrentUser();

  if (!user) {
    return response;
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");

  if (!(file instanceof File)) {
    return jsonError("请选择要导入的论文文件。");
  }

  if (file.size > MAX_FILE_BYTES) {
    return jsonError("当前版本单个文件最多支持 15MB。");
  }

  try {
    const document = await parseDocumentFile(file);

    return Response.json({
      document,
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "文件解析失败，请换一个文件重试。",
      422,
    );
  }
}
