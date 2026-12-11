import Comment from "../Modals/comment.js";
import User from "../Modals/Auth.js";
import mongoose from "mongoose";
/* ===========================
   POST COMMENT (ALLOW ALL)
=========================== */
export const postcomment = async (req, res) => {
  try {
    const { videoid, userid, commentbody, city } = req.body;
    if (!commentbody || !commentbody.trim()) {
      return res.status(400).json({ message: "Comment cannot be empty" });
    }
    const specialCharsRegex = /[@#$%^&*<>~|]/;
    if (specialCharsRegex.test(commentbody)) {
      return res.status(400).json({ message: "Comments with special characters are not allowed" });
    }
    const user = await User.findById(userid);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    const newComment = new Comment({
      videoid,
      userid,
      usercommented: user.name,
      usercity: city || "Unknown City",
      commentbody,              // ✅ ANY LANGUAGE
      likes: [],
      dislikes: [],
      commentedon: new Date(),
    });
    await newComment.save();
    res.status(200).json(newComment);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Something went wrong" });
  }
};
/* ===========================
   GET COMMENTS
=========================== */
export const getallcomment = async (req, res) => {
  try {
    const { videoid } = req.params;
    const comments = await Comment.find({ videoid }).sort({
      commentedon: -1,
    });
    res.status(200).json(comments);
  } catch (error) {
    res.status(500).json({ message: "Something went wrong" });
  }
};
/* ===========================
   DELETE COMMENT
=========================== */
export const deletecomment = async (req, res) => {
  const { id } = req.params;
  try {
    await Comment.findByIdAndDelete(id);
    res.status(200).json({ comment: true });
  } catch (error) {
    res.status(500).json({ message: "Delete failed" });
  }
};
/* ===========================
   LIKE COMMENT
=========================== */
export const likeComment = async (req, res) => {
  const { id } = req.params;
  const { userid } = req.body;
  const comment = await Comment.findById(id);
  if (!comment) return res.status(404).json({ message: "Comment not found" });
  if (!comment.likes.includes(userid)) {
    comment.likes.push(userid);
    comment.dislikes = comment.dislikes.filter((u) => u !== userid);
  }
  await comment.save();
  res.json(comment);
};
/* ===========================
   DISLIKE COMMENT
=========================== */
export const dislikeComment = async (req, res) => {
  const { id } = req.params;
  const { userid } = req.body;
  const comment = await Comment.findById(id);
  if (!comment) return res.status(404).json({ message: "Comment not found" });
  if (!comment.dislikes.includes(userid)) {
    comment.dislikes.push(userid);
    comment.likes = comment.likes.filter((u) => u !== userid);
  }
  if (comment.dislikes.length >= 2) {
    await Comment.findByIdAndDelete(id);
    return res.json({ deleted: true, _id: id });
  }
  await comment.save();
  res.json(comment);
};
/* ===========================
   EDIT COMMENT
=========================== */
export const editcomment = async (req, res) => {
  const { id } = req.params;
  const { commentbody } = req.body;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(404).send("Comment unavailable");
  }
  const updated = await Comment.findByIdAndUpdate(
    id,
    { commentbody },
    { new: true }
  );
  res.status(200).json(updated);
};
const GOOGLE_TIMEOUT_MS = 3500;
const FALLBACK_TIMEOUT_MS = 4000;
const TRANSLATE_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function inferSourceLang(text, targetLang) {
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  if (/[\u0600-\u06FF]/.test(text)) return "ar";
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh-CN";
  if (/[\u0400-\u04FF]/.test(text)) return "ru";
  return targetLang === "en" ? "es" : "en";
}

/* ===========================
   TRANSLATE COMMENT
=========================== */
export const translateComment = async (req, res) => {
  const { text, targetLang } = req.body ?? {};
  if (typeof text !== "string" || !text.trim() || typeof targetLang !== "string" || !targetLang.trim()) {
    return res.status(400).json({ message: "Missing text or target language" });
  }

  const trimmedText = text.trim();
  const trimmedLang = targetLang.trim();
  const axios = (await import("axios")).default;

  const translateViaGoogle = async () => {
    const response = await axios.get(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(trimmedLang)}&dt=t&q=${encodeURIComponent(trimmedText)}`,
      {
        timeout: GOOGLE_TIMEOUT_MS,
        headers: { "User-Agent": TRANSLATE_USER_AGENT },
      }
    );
    if (Array.isArray(response.data?.[0])) {
      const translated = response.data[0]
        .map((item) => (Array.isArray(item) && typeof item[0] === "string" ? item[0] : ""))
        .join("");
      if (translated) return translated;
    }
    throw new Error("Invalid Google Translate response");
  };

  const translateViaLingva = async () => {
    const safeText = trimmedText.replace(/\//g, " ");
    const response = await axios.get(
      `https://lingva.ml/api/v1/auto/${encodeURIComponent(trimmedLang)}/${encodeURIComponent(safeText)}`,
      { timeout: FALLBACK_TIMEOUT_MS }
    );
    if (typeof response.data?.translation === "string" && response.data.translation) {
      return response.data.translation;
    }
    throw new Error("Invalid Lingva response");
  };

  const translateViaMyMemory = async () => {
    const sourceLang = inferSourceLang(trimmedText, trimmedLang);
    if (sourceLang === trimmedLang) return trimmedText;
    const response = await axios.get(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmedText)}&langpair=${encodeURIComponent(`${sourceLang}|${trimmedLang}`)}`,
      { timeout: FALLBACK_TIMEOUT_MS }
    );
    if (
      response.data?.responseStatus === 200 &&
      typeof response.data?.responseData?.translatedText === "string" &&
      response.data.responseData.translatedText
    ) {
      return response.data.responseData.translatedText;
    }
    throw new Error("Invalid MyMemory response");
  };

  try {
    const translatedText = await translateViaGoogle();
    return res.status(200).json({ translatedText });
  } catch (googleErr) {
    try {
      const translatedText = await Promise.any([
        translateViaLingva(),
        translateViaMyMemory(),
      ]);
      return res.status(200).json({ translatedText });
    } catch (fallbackErr) {
      console.error("All translation providers failed:", googleErr?.message, fallbackErr);
      return res.status(500).json({ message: "Translation failed" });
    }
  }
};