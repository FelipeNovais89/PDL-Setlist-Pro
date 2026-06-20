import jsPDF from "jspdf";
import { SetlistItem, Block } from "../types";
import { transposeChordText } from "./musicUtils";

export function exportToPDF(blocks: Block[], setlistName: string) {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const flatItems = blocks.flatMap(b => b.items);
  let isFirstPage = true;

  flatItems.forEach((item, index) => {
    if (!isFirstPage) {
      doc.addPage();
    }
    isFirstPage = false;

    if (item.type === "music") {
      // Helper to sanitize symbols for PDF
      const sanitize = (text: string) => {
        return text
          .replace(/┓/g, "|")
          .replace(/┛/g, "|")
          .replace(/┏/g, "|")
          .replace(/┗/g, "|");
      };

      // Header
      doc.setFont("Courier", "bold");
      doc.setFontSize(18);
      doc.text((item.title || "").toUpperCase(), 15, 20);
      
      doc.setFont("Courier", "normal");
      doc.setFontSize(12);
      doc.text(item.artist || "", 15, 26);

      doc.setFontSize(9);
      doc.setFont("Courier", "bold");
      doc.text("TOM", 160, 18);
      doc.text("BPM", 180, 18);
      
      doc.setFontSize(14);
      doc.text(item.tom || "", 160, 24);
      doc.text(item.bpm || "", 180, 24);

      doc.setLineWidth(0.2);
      doc.line(15, 29, 195, 29);

      let y = 36;
      
      // Obs & Prep
      if (item.obs) {
        doc.setFontSize(9);
        doc.setFont("Courier", "bold");
        doc.text("OBSERVAÇÕES:", 15, y);
        doc.setFont("Courier", "normal");
        const splitObs = doc.splitTextToSize(item.obs, 170);
        doc.text(splitObs, 15, y + 4);
        y += 6 + (splitObs.length * 4);
      }

      if (item.preparacao) {
        doc.setFontSize(9);
        doc.setFont("Courier", "bold");
        doc.text("PREPARAÇÃO:", 15, y);
        doc.setFont("Courier", "normal");
        const splitPrep = doc.splitTextToSize(item.preparacao, 170);
        doc.text(splitPrep, 15, y + 4);
        y += 6 + (splitPrep.length * 4);
      }

      // Introdução
      if (item.introducao && (item.viewMode !== 'letras')) {
        doc.setFontSize(9);
        doc.setFont("Courier", "bold");
        doc.text("INTRODUÇÃO:", 15, y);
        const transposedIntro = transposeChordText(item.introducao, item.tom_original || "C", item.tom || "C");
        const introLines = transposedIntro.split("\n");
        y += 4;
        
        doc.setFontSize(11);
        for (const line of introLines) {
          const sanitizedLine = sanitize(line);
          if (sanitizedLine.startsWith("|")) {
            doc.setFont("Courier", "bold");
            doc.text(sanitizedLine.slice(1), 15, y);
          } else if (sanitizedLine.startsWith("T|")) {
            doc.setFont("Courier", "bold");
            doc.text(sanitizedLine.slice(2), 15, y);
          } else {
            doc.setFont("Courier", "normal");
            doc.text(sanitizedLine, 15, y);
          }
          y += 5;
        }
        y += 2;
      }

      // Main Content
      const contentToUse = item.use_simplificada && item.content_simplificada ? item.content_simplificada : (item.content || "");
      const content = transposeChordText(contentToUse, item.tom_original || "C", item.tom || "C");
      const rawLines = content.split("\n");
      
      const filteredLines = rawLines.filter(line => {
        if (item.viewMode === 'letras') {
          return !line.startsWith("|") && !line.startsWith("T|");
        }
        return true;
      }).map(line => sanitize(line));

      if (filteredLines.length > 0) {
        // Calculate font size
        const availableWidth = 180;
        const availableHeight = 270 - y - 10; // Margin for footer
        
        const maxLineLength = Math.max(...filteredLines.map(l => {
          if (l.startsWith("|")) return l.length - 1;
          if (l.startsWith("T|")) return l.length - 2;
          return l.length;
        }), 1);
        
        const ptToMm = 25.4 / 72;
        const charWidthMm = 0.6 * ptToMm; // Monospace approximation
        const maxFontSizeForWidth = availableWidth / (maxLineLength * charWidthMm);
        const maxFontSizeForHeight = availableHeight / (filteredLines.length * 1.2 * ptToMm);
        
        let fontSize = Math.min(12, maxFontSizeForWidth, maxFontSizeForHeight);
        fontSize = Math.max(6, fontSize);
        
        doc.setFontSize(fontSize);
        const lineHeight = fontSize * 1.2 * ptToMm;

        for (const line of filteredLines) {
          if (line.startsWith("|")) {
            doc.setFont("Courier", "bold");
            doc.text(line.slice(1), 15, y);
          } else if (line.startsWith("T|")) {
            doc.setFont("Courier", "bold");
            doc.text(line.slice(2), 15, y);
          } else {
            doc.setFont("Courier", "normal");
            doc.text(line, 15, y);
          }
          y += lineHeight;
        }
      }

      // Footer
      const nextItem = index < flatItems.length - 1 ? flatItems[index + 1] : null;
      if (nextItem) {
        doc.setLineWidth(0.2);
        doc.line(15, 275, 195, 275);
        
        doc.setFontSize(9);
        doc.setFont("Courier", "bold");
        doc.text("PRÓXIMA:", 15, 281);
        
        doc.setFontSize(14);
        const nextTitle = nextItem.type === "music" ? nextItem.title : nextItem.label;
        doc.text((nextTitle || "").toUpperCase(), 15, 287);

        if (nextItem.type === "music") {
          doc.setFontSize(9);
          doc.text("TOM", 160, 281);
          doc.text("BPM", 180, 281);
          
          doc.setFontSize(14);
          doc.text(nextItem.tom || "", 160, 287);
          doc.text(nextItem.bpm || "", 180, 287);
        }
      }
    } else {
      // Pause Page
      doc.setFontSize(40);
      doc.setFont("Courier", "bold");
      doc.text((item.label || "PAUSA").toUpperCase(), 105, 140, { align: "center" });
      
      // Footer for Pause Page
      const nextItem = index < flatItems.length - 1 ? flatItems[index + 1] : null;
      if (nextItem) {
        doc.setLineWidth(0.2);
        doc.line(15, 275, 195, 275);
        
        doc.setFontSize(10);
        doc.setFont("Courier", "bold");
        doc.text("PRÓXIMA:", 15, 282);
        
        doc.setFontSize(16);
        const nextTitle = nextItem.type === "music" ? nextItem.title : nextItem.label;
        doc.text((nextTitle || "").toUpperCase(), 15, 289);

        if (nextItem.type === "music") {
          doc.setFontSize(10);
          doc.text("TOM", 160, 282);
          doc.text("BPM", 180, 282);
          
          doc.setFontSize(16);
          doc.text(nextItem.tom || "", 160, 289);
          doc.text(nextItem.bpm || "", 180, 289);
        }
      }
    }
  });

  doc.save(`${setlistName}.pdf`);
}
