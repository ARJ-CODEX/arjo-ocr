# ARJO OCR — Guide

Extract text from images on Linux, locally, with the Tesseract OCR engine.

## Honest engine note

ARJO OCR uses the system **Tesseract** engine; it does not bundle a fake
recognizer and never uploads your images. If Tesseract is not installed,
the app says so clearly and shows the install command:

    sudo apt install tesseract-ocr

Add language packs as needed, for example `tesseract-ocr-fas` for Persian
or `tesseract-ocr-ara` for Arabic, then restart the app. Installed
languages are detected automatically.

## Use

1. Drop, paste, or choose an image (screenshot, scan, photo).
2. Check the preprocessed preview: grayscale, optional binarization
   threshold, invert for light-on-dark text, and 1×/2×/3× upscale.
   Small or blurry text usually reads best at 2× with threshold on.
3. Pick the language and page layout mode (automatic, block, columns,
   sparse, single line/word).
4. **Recognize text**. The result is editable; average word confidence is
   reported when requested.
5. Copy the text or save it as a `.txt` file. The last 20 recognitions of
   the session can be restored from history.

## Tips

- Straight, high-contrast images recognize best; crop to the text area.
- If nothing is found, try invert or a different layout mode.
- Temporary OCR input files are deleted after every run.
