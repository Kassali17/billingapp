window.BillingPdf = (() => {
  function safe(value) {
    return String(value ?? '').replace(/\\u20B9/g, 'Rs ').replace(/[\\u00D7\\u00B7\\u2013\\u2014]/g, '-').replace(/[^\\x20-\\x7E]/g, '?').replace(/\\s+/g, ' ').trim();
  }
  function escapePdf(value) {
    return safe(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }
  function wrap(value, max = 68) {
    const words = safe(value).split(' ');
    const lines = [];
    let line = '';
    words.forEach(word => {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length > max && line) { lines.push(line); line = word; }
      else line = candidate;
    });
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }
  function build(data) {
    const addressLines = wrap(data.shop.address, 72);
    const phones = [data.shop.phone, data.shop.phone2].filter(Boolean).join('  |  ');
    const height = Math.max(842, 520 + addressLines.length * 12 + data.items.length * 20);
    const commands = [];
    const color = hex => {
      const value = hex.replace('#', '');
      return [0, 2, 4].map(i => (parseInt(value.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
    };
    const drawText = (x, y, size, value, bold = false, shade = '#172541') => {
      commands.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color(shade)} rg ${x} ${y} Td (${escapePdf(value)}) Tj ET`);
    };
    commands.push(`q ${color('#0D3479')} rg 0 ${height - (100 + addressLines.length * 12)} 595 ${100 + addressLines.length * 12} re f Q`);
    drawText(44, height - 40, 20, data.shop.name || 'US Mobiles', true, '#FFFFFF');
    drawText(44, height - 60, 10, data.shop.tagline || 'Mobile Sales & Service', false, '#E8F1FF');
    let headerY = height - 80;
    addressLines.forEach(line => { drawText(44, headerY, 9, line, false, '#FFFFFF'); headerY -= 12; });
    if (phones) drawText(44, headerY, 9, `Phone: ${phones}`, true, '#FFFFFF');

    let y = height - (122 + addressLines.length * 12);
    drawText(44, y, 13, `SALES RECEIPT  ${data.invoice}`, true, '#0D3479'); y -= 20;
    drawText(44, y, 9, `Date: ${data.date}`); y -= 16;
    if (data.customer) { drawText(44, y, 9, `Customer: ${data.customer}`); y -= 14; }
    if (data.phone) { drawText(44, y, 9, `Phone: ${data.phone}`); y -= 14; }
    y -= 8;
    commands.push(`q 0.75 G 0.7 w 44 ${y} m 551 ${y} l S Q`); y -= 18;
    drawText(44, y, 9, 'ITEM', true, '#52637D');
    drawText(390, y, 9, 'QTY', true, '#52637D');
    drawText(452, y, 9, 'AMOUNT', true, '#52637D'); y -= 10;
    commands.push(`q 0.85 G 0.5 w 44 ${y} m 551 ${y} l S Q`); y -= 16;
    data.items.forEach(item => {
      const serviceBreakdown = item.type === 'service' ? ` (Spare parts Rs ${Number(item.partsPrice || 0).toFixed(2)} + service charge Rs ${Number(item.serviceCharge || 0).toFixed(2)})` : '';
      const lines = wrap(`${item.type === 'service' ? 'Service' : 'Product'}: ${item.name}${item.model ? ` (Model: ${item.model})` : ''}${serviceBreakdown}`, 48);
      drawText(44, y, 9, lines[0]);
      drawText(390, y, 9, String(item.qty));
      drawText(452, y, 9, safe(`Rs ${Number(item.price * item.qty).toFixed(2)}`));
      y -= 14;
      lines.slice(1).forEach(line => { drawText(54, y, 8, line, false, '#52637D'); y -= 12; });
      commands.push(`q 0.92 G 0.35 w 44 ${y + 3} m 551 ${y + 3} l S Q`);
      y -= 6;
    });
    y -= 4;
    drawText(350, y, 9, 'Subtotal'); drawText(455, y, 9, `Rs ${Number(data.subtotal).toFixed(2)}`); y -= 15;
    if (data.discount > 0) { drawText(350, y, 9, 'Discount'); drawText(455, y, 9, `- Rs ${Number(data.discount).toFixed(2)}`); y -= 15; }
    if (data.hasTax) { drawText(350, y, 9, `GST (${data.taxRate}%)`); drawText(455, y, 9, `Rs ${Number(data.tax).toFixed(2)}`); y -= 15; }
    commands.push(`q 0.65 G 0.8 w 340 ${y + 7} m 551 ${y + 7} l S Q`);
    drawText(350, y - 9, 12, 'TOTAL', true, '#0D3479'); drawText(445, y - 9, 12, `Rs ${Number(data.total).toFixed(2)}`, true, '#0D3479'); y -= 34;
    drawText(44, y, 9, `Payment method: ${data.payment}`); y -= 28;
    drawText(44, y, 10, 'Thank you for shopping with us!', true, '#0D3479');

    const stream = commands.join('\n');
    const objects = {
      1: '<< /Type /Catalog /Pages 2 0 R >>',
      2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      3: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 ${height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
      4: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      5: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
      6: `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    };
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let id = 1; id <= 6; id++) {
      offsets[id] = pdf.length;
      pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
    }
    const xref = pdf.length;
    pdf += 'xref\n0 7\n0000000000 65535 f \n';
    for (let id = 1; id <= 6; id++) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
    return `${pdf}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  }
  return { build };
})();
