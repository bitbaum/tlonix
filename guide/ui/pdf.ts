// A PDF somebody attaches (chatkit's reader): its words, or pictures of its
// pages when it holds none. A file of its own, fetched with the first PDF, so
// that a window that never sees one stays light. The PDF never leaves this
// computer as a file; what is read in it goes with the question.
import { readPdf } from "@bitbaum/chatkit/pdf";

(window as unknown as { __readPdf: typeof readPdf }).__readPdf = readPdf;
