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

  var box = document.createElement("form");
  box.setAttribute("aria-label", "Enviar feedback");
  box.style.cssText = "font-family:Inter,system-ui,sans-serif;max-width:360px;padding:16px;border:1px solid #e5e7eb;border-radius:12px";
  box.innerHTML =
    '<label for="fb-texto" style="display:block;margin-bottom:8px;font-weight:600">Como foi sua experiência?</label>' +
    '<textarea id="fb-texto" maxlength="2000" required style="width:100%;min-height:96px;padding:8px;box-sizing:border-box"></textarea>' +
    '<button type="submit" style="margin-top:12px;padding:8px 16px;background:#4F46E5;color:#fff;border:0;border-radius:8px;cursor:pointer">Enviar</button>' +
    '<p id="fb-msg" role="status" aria-live="polite" style="margin:12px 0 0"></p>';
  s.parentNode.insertBefore(box, s);

  box.addEventListener("submit", function (e) {
    e.preventDefault();
    var msg = box.querySelector("#fb-msg");
    var texto = box.querySelector("#fb-texto").value;
    // idempotencyKey: um reenvio por falha de rede não duplica o feedback.
    var chave = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
    fetch(apiUrl + "/api/v1/feedbacks", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify({ conteudo: texto, idempotencyKey: chave }),
    })
      .then(function (r) {
        if (r.status === 202) { msg.textContent = "Recebemos seu feedback. Obrigado!"; box.reset(); }
        else if (r.status === 429) { msg.textContent = "Muitos envios agora. Tente novamente em instantes."; }
        else { msg.textContent = "Não foi possível enviar. Revise o texto e tente de novo."; }
      })
      .catch(function () { msg.textContent = "Sem conexão. Tente novamente."; });
  });
})();
