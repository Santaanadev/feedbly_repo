/**
 * Widget do Feedbly. Instalação (uma linha no site do cliente):
 *   <script src="https://SEU-CLOUDFRONT/widget.js"
 *           data-api-url="https://SEU-API/prod" data-api-key="CHAVE-PUBLICA"></script>
 * A API Key de ingestão é pública por desenho: o usage plan limita taxa e cota, e ela só permite
 * enviar feedbacks (nunca ler). O tenant é resolvido no servidor a partir da chave.
 */
(function () {
  var s = document.currentScript;
  var apiUrl = s.getAttribute("data-api-url");
  var apiKey = s.getAttribute("data-api-key");
  var LIMITE = 2000;

  // Estilos com prefixo "fbw-" para não conflitar com o CSS do site que instala o widget.
  var css =
    ".fbw{font-family:Inter,system-ui,-apple-system,sans-serif;color:#1f2937;background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;max-width:440px;box-shadow:0 8px 24px rgba(17,24,39,.06)}" +
    ".fbw h3{margin:0 0 4px;font-size:18px}" +
    ".fbw .fbw-sub{margin:0 0 16px;font-size:14px;color:#6b7280}" +
    ".fbw fieldset{border:0;margin:0 0 16px;padding:0}" +
    ".fbw legend{font-size:14px;font-weight:600;margin-bottom:8px}" +
    ".fbw .fbw-estrelas{display:flex;gap:4px}" +
    ".fbw .fbw-estrela{background:none;border:0;padding:2px;font-size:28px;line-height:1;color:#d1d5db;cursor:pointer}" +
    ".fbw .fbw-estrela.on{color:#f59e0b}" +
    ".fbw .fbw-estrela:focus-visible{outline:2px solid #4f46e5;border-radius:4px}" +
    ".fbw label{display:block;font-size:14px;font-weight:600;margin-bottom:8px}" +
    ".fbw textarea{width:100%;min-height:110px;padding:12px;box-sizing:border-box;border:1px solid #d1d5db;border-radius:10px;font:inherit;font-size:15px;resize:vertical}" +
    ".fbw textarea:focus{outline:2px solid #4f46e5;border-color:transparent}" +
    ".fbw .fbw-rodape{display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:12px}" +
    ".fbw .fbw-cont{font-size:12px;color:#9ca3af}" +
    ".fbw button[type=submit]{padding:10px 20px;background:#4f46e5;color:#fff;border:0;border-radius:10px;font:inherit;font-weight:600;cursor:pointer}" +
    ".fbw button[type=submit]:disabled{opacity:.6;cursor:wait}" +
    // A mensagem ocupa a largura toda do card: borda direita alinhada com a caixa de texto e o botão.
    ".fbw .fbw-msg{margin:12px 0 0;font-size:16px;font-weight:600;text-align:left;box-sizing:border-box;width:100%}" +
    ".fbw .fbw-msg:empty{display:none}" +
    ".fbw .fbw-msg.ok{color:#166534;background:#dcfce7;border:1px solid #86efac;border-radius:10px;padding:12px 14px}" +
    ".fbw .fbw-msg.erro{color:#991b1b;background:#fee2e2;border:1px solid #fca5a5;border-radius:10px;padding:12px 14px}" +
    ".fbw .fbw-marca{margin:16px 0 0;font-size:12px;color:#9ca3af;text-align:right}";
  var estilo = document.createElement("style");
  estilo.textContent = css;
  document.head.appendChild(estilo);

  var box = document.createElement("form");
  box.className = "fbw";
  box.setAttribute("aria-label", "Enviar feedback");
  var estrelas = "";
  for (var i = 1; i <= 5; i++) {
    estrelas += '<button type="button" class="fbw-estrela" data-nota="' + i + '" aria-label="' + i + (i === 1 ? " estrela" : " estrelas") + '" aria-pressed="false">★</button>';
  }
  box.innerHTML =
    "<h3>Como foi sua experiência?</h3>" +
    '<p class="fbw-sub">Sua opinião chega direto para a nossa equipe.</p>' +
    "<fieldset><legend>Sua nota (opcional)</legend><div class=\"fbw-estrelas\">" + estrelas + "</div></fieldset>" +
    '<label for="fbw-texto">Conte o que aconteceu</label>' +
    '<textarea id="fbw-texto" maxlength="' + LIMITE + '" required placeholder="Ex.: o pedido chegou rápido, mas a embalagem veio amassada."></textarea>' +
    '<div class="fbw-rodape"><span class="fbw-cont" aria-live="off">0/' + LIMITE + "</span>" +
    '<button type="submit">Enviar feedback</button></div>' +
    '<p class="fbw-msg" role="status" aria-live="polite"></p>' +
    '<p class="fbw-marca">Feedback por Feedbly</p>';
  s.parentNode.insertBefore(box, s);

  var nota = null;
  var botoesNota = box.querySelectorAll(".fbw-estrela");
  function pintar() {
    for (var j = 0; j < botoesNota.length; j++) {
      var ligada = nota !== null && j < nota;
      botoesNota[j].classList.toggle("on", ligada);
      botoesNota[j].setAttribute("aria-pressed", String(nota === j + 1));
    }
  }
  for (var k = 0; k < botoesNota.length; k++) {
    botoesNota[k].addEventListener("click", function () {
      var n = Number(this.getAttribute("data-nota"));
      nota = nota === n ? null : n; // clicar de novo na mesma estrela desmarca
      pintar();
    });
  }

  var texto = box.querySelector("#fbw-texto");
  var contador = box.querySelector(".fbw-cont");
  texto.addEventListener("input", function () {
    contador.textContent = texto.value.length + "/" + LIMITE;
  });

  var msg = box.querySelector(".fbw-msg");
  var enviar = box.querySelector("button[type=submit]");
  function mostrar(textoMsg, tipo) {
    msg.textContent = textoMsg;
    msg.className = "fbw-msg " + tipo;
  }

  box.addEventListener("submit", function (e) {
    e.preventDefault();
    // idempotencyKey: um reenvio por falha de rede não duplica o feedback.
    var chave = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
    var corpo = { conteudo: texto.value, idempotencyKey: chave };
    if (nota !== null) corpo.nota = nota;

    enviar.disabled = true;
    enviar.textContent = "Enviando...";
    mostrar("", "");
    fetch(apiUrl + "/api/v1/feedbacks", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify(corpo),
    })
      .then(function (r) {
        if (r.status === 202) {
          mostrar("Recebemos seu feedback. Obrigado!", "ok");
          box.reset();
          nota = null;
          pintar();
          contador.textContent = "0/" + LIMITE;
        } else if (r.status === 429) {
          mostrar("Muitos envios agora. Tente novamente em instantes.", "erro");
        } else {
          mostrar("Não foi possível enviar. Revise o texto e tente de novo.", "erro");
        }
      })
      .catch(function () { mostrar("Sem conexão. Tente novamente.", "erro"); })
      .then(function () {
        enviar.disabled = false;
        enviar.textContent = "Enviar feedback";
      });
  });
})();
