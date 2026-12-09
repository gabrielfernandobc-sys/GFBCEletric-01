"""Testes do servidor local (python3 -m unittest discover -s testes -p '*_test.py')."""
import http.client
import http.server
import json
import os
import sys
import threading
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import servidor_local as S  # noqa: E402


class RelogioFalso:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


class TesteControleAcesso(unittest.TestCase):
    def test_este_computador_sempre_acessa(self):
        c = S.ControleAcesso(modo_rede=False)
        self.assertEqual(c.autorizar('127.0.0.1', None)[:2], (True, 200))
        self.assertEqual(c.autorizar('::1', None)[:2], (True, 200))

    def test_rede_desligada_por_padrao(self):
        c = S.ControleAcesso()
        ok, status, motivo = c.autorizar('192.168.0.20', '123456')
        self.assertFalse(ok)
        self.assertEqual(status, 403)
        self.assertIn('--rede', motivo)

    def test_rede_exige_o_pin(self):
        c = S.ControleAcesso(modo_rede=True, pin='482913')
        self.assertEqual(c.autorizar('192.168.0.20', None)[:2], (False, 401))
        self.assertEqual(c.autorizar('192.168.0.20', '000000')[:2], (False, 401))
        self.assertEqual(c.autorizar('192.168.0.20', '482913')[:2], (True, 200))
        self.assertEqual(c.autorizar('192.168.0.20', ' 482913 ')[:2], (True, 200))

    def test_tentativas_erradas_bloqueiam_o_aparelho(self):
        relogio = RelogioFalso()
        c = S.ControleAcesso(modo_rede=True, pin='482913', max_tentativas=3, bloqueio_segundos=300, relogio=relogio)
        for _ in range(3):
            self.assertEqual(c.autorizar('192.168.0.66', '111111')[1], 401)
        # bloqueado até com o PIN certo; outro aparelho continua livre
        self.assertEqual(c.autorizar('192.168.0.66', '482913')[1], 429)
        self.assertEqual(c.autorizar('192.168.0.20', '482913')[1], 200)
        relogio.t += 301
        self.assertEqual(c.autorizar('192.168.0.66', '482913')[1], 200)

    def test_trocar_de_ip_nao_da_tentativas_novas(self):
        relogio = RelogioFalso()
        c = S.ControleAcesso(modo_rede=True, pin='482913', max_tentativas=3, bloqueio_segundos=300, relogio=relogio, max_falhas_globais=5)
        for i in range(5):
            self.assertEqual(c.autorizar(f'192.168.0.{100 + i}', '111111')[1], 401)
        # a rede toda espera; este computador continua usando
        self.assertEqual(c.autorizar('192.168.0.200', '482913')[1], 429)
        self.assertEqual(c.autorizar('127.0.0.1', None)[1], 200)
        relogio.t += 301
        self.assertEqual(c.autorizar('192.168.0.200', '482913')[1], 200)

    def test_modo_e_pin(self):
        self.assertEqual(S.definir_modo_acesso(), (True, None, None))
        self.assertEqual(S.definir_modo_acesso(rede=True, somente_local=True), (True, None, None))
        self.assertEqual(S.definir_modo_acesso(rede=True, pin_informado='12345678'), (False, '12345678', None))
        local, pin, aviso = S.definir_modo_acesso(rede=True, pin_informado='12')
        self.assertFalse(local)
        self.assertRegex(pin, r'^\d{6}$')
        self.assertIn('6 a 12', aviso)
        self.assertRegex(S.gerar_pin(), r'^\d{6}$')


class HandlerSilencioso(S.CustomHandler):
    def log_message(self, *args):
        pass


class TesteServidor(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.chdir(S.DIRETORIO_BASE)
        cls.srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), HandlerSilencioso)
        cls.porta = cls.srv.server_address[1]
        cls.thread = threading.Thread(target=cls.srv.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def pedir(self, metodo, caminho, host=None, cabecalhos=None, corpo=None, app=True):
        con = http.client.HTTPConnection('127.0.0.1', self.porta, timeout=10)
        cab = {'Host': host or f'127.0.0.1:{self.porta}'}
        if app:
            cab[S.CABECALHO_APP] = '1'
        cab.update(cabecalhos or {})
        con.request(metodo, caminho, body=corpo, headers=cab)
        r = con.getresponse()
        resposta = r.read()
        con.close()
        return r.status, resposta

    def get(self, caminho, host=None, **kw):
        return self.pedir('GET', caminho, host, **kw)

    def test_api_deste_computador(self):
        status, corpo = self.get('/api/status')
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(corpo)['status'], 'online')

    def test_bloqueia_host_de_outro_site(self):
        status, _ = self.get('/api/status', host='site-malicioso.com')
        self.assertEqual(status, 403)

    def test_nao_serve_arquivos_de_desenvolvimento(self):
        for caminho in ('/servidor_local.py', '/.git/config', '/testes/servidor_local_test.py', '/servidor_ativacao/regras.js', '/normas/LEIA-ME.md', '/package.json', '/package-lock.json', '/tailwind.config.js', '/css/tailwind.src.css',
                        # no Windows o disco ignora maiúsculas e pontos no fim e aceita nomes curtos (8.3)
                        '/SERVIDOR_ATIVACAO/regras.js', '/servidor_ativacao./regras.js', '/SERVID~1/regras.js', '/Scripts/licenca.js',
                        '/js/../servidor_ativacao/regras.js', '/index.html::$DATA', '/js%5c..%5cservidor_local.py'):
            status, _ = self.get(caminho)
            self.assertIn(status, (403, 404), caminho)
        # o app continua sendo servido
        for caminho in ('/', '/index.html', '/manifest.json', '/js/nbr5410.js', '/css/tailwind.css', '/js/app/01-dados-estado.js', '/libs/fontawesome/css/all.min.css', '/icon-192.png'):
            status, _ = self.get(caminho)
            self.assertEqual(status, 200, caminho)

    def test_api_recusa_pedido_de_fora_do_app(self):
        # formulário ou imagem de outro site (sem o cabeçalho do app), iframe sandbox (Origin null)
        # e navegador avisando que o pedido veio de outro site: tudo recusado antes de mexer nos projetos
        self.assertEqual(self.get('/api/status', app=False)[0], 403)
        self.assertEqual(self.get('/api/status', cabecalhos={'Origin': 'null'})[0], 403)
        self.assertEqual(self.get('/api/status', cabecalhos={'Sec-Fetch-Site': 'cross-site'})[0], 403)
        self.assertEqual(self.get('/api/status', cabecalhos={'Origin': 'https://site-malicioso.com'})[0], 403)
        corpo = json.dumps({'arquivo': 'x.proeletrica'})
        status, _ = self.pedir('POST', '/api/projetos/excluir', corpo=corpo, app=False,
                               cabecalhos={'Origin': 'null', 'Content-Type': 'text/plain'})
        self.assertEqual(status, 403)
        # o próprio app (mesma origem, com o cabeçalho) continua funcionando
        status, _ = self.get('/api/status', cabecalhos={'Origin': f'http://127.0.0.1:{self.porta}', 'Sec-Fetch-Site': 'same-origin'})
        self.assertEqual(status, 200)

    def test_post_fora_da_api_nao_le_o_corpo(self):
        status, _ = self.pedir('POST', '/index.html', corpo=b'x' * 1024, cabecalhos={'Content-Type': 'text/plain'})
        self.assertEqual(status, 404)


if __name__ == '__main__':
    unittest.main()
