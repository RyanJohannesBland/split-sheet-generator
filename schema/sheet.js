import * as yup from "yup";
import artistSchema from "@/schema/artist";

export default yup.object().shape({
  songTitle: yup.string().required(),
  templateId: yup.string().required(),
  title: yup.string().required(),
  key: yup.string().required(),
  bpm: yup.string().required(),
  contributors: yup
    .array()
    .of(
      yup.object().shape({
        role: yup.string().oneOf(["producer", "artist"]).required(),
        artist: artistSchema.required(),
        percentage: yup.number().min(0).max(100).required(),
      }),
    )
    .min(1, "Add at least one contributor."),
});
