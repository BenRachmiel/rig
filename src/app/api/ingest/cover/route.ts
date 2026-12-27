import { ApiError, badRequest, failAs, route } from "@/lib/api-error";
import { imageType, MAX_COVER_BYTES } from "@/lib/image-type";
import { uploadCover, view } from "@/lib/ingest/service";

/** Use a picture from the owner's computer as the cover of a staged album. */
export const POST = route(async (request: Request) => {
  const form = await failAs(400, () => request.formData());
  const id = form.get("id");
  const image = form.get("image");
  if (typeof id !== "string" || !(image instanceof File)) throw badRequest("id and image required");
  if (image.size > MAX_COVER_BYTES) throw new ApiError("Image too large", 413);
  const data = Buffer.from(await image.arrayBuffer());
  if (!imageType(data)) throw badRequest("Not a JPEG, PNG or WebP image");
  await uploadCover(id, data);
  return Response.json(view());
});
