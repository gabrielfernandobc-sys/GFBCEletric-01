# -*- coding: utf-8 -*-
"""
Servidor Web Local para PRO-ELÉTRICA CAD NBR 5410
Permite abrir a aplicação em qualquer navegador na rede local (Wi-Fi / LAN)
e gerencia o salvamento/carregamento direto de projetos na pasta 'projetos/'.
"""

import os
import sys
import json
import socket
import datetime
import subprocess
import http.server
import ipaddress
import argparse
import tempfile
import shutil
import hmac
import secrets
import re
import threading
import time
from urllib.parse import unquote, parse_qs, urlparse, quote
import urllib.request
import urllib.error

# Configura codificação do console para UTF-8 de forma segura
if hasattr(sys.stdout, 'reconfigure'):
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass

PORTA_PADRAO = 8080
DIRETORIO_BASE = os.path.dirname(os.path.abspath(__file__))
PASTA_PROJETOS = os.path.join(DIRETORIO_BASE, 'projetos')
PASTA_LIXEIRA = os.path.join(PASTA_PROJETOS, 'lixeira')

# Tamanho máximo aceito no corpo de uma requisição POST (projetos grandes com várias plantas)
TAMANHO_MAX_CORPO = 50 * 1024 * 1024  # 50 MB

# Apenas estes tipos de arquivo podem ser servidos como conteúdo estático.
# Evita expor .git/, scripts .py/.bat e outros arquivos da pasta do aplicativo.
EXTENSOES_ESTATICAS = {
    '.html', '.js', '.css', '.json', '.png', '.svg', '.ico', '.jpg', '.jpeg',
    '.webp', '.woff', '.woff2', '.ttf', '.webmanifest', '.txt'
}

# Arquivos de desenvolvimento que não devem ser servidos mesmo tendo extensão permitida
ARQUIVOS_DESENVOLVIMENTO = {
    'package.json', 'package-lock.json', 'tailwind.config.js', 'relatorio_testes.html',
    'tailwind.src.css'
}

# Pastas servidas (o resto só pela API ou nada). Lista do que PODE, e não do que não pode: no
# Windows o disco ignora maiúsculas, pontos no fim e aceita nomes curtos (SERVID~1), e uma lista
# de proibidos era contornada com /SERVIDOR_ATIVACAO/..., /projetos./... ou /SERVID~1/...
PASTAS_ESTATICAS = {'css', 'js', 'libs'}
# Cada parte do caminho: letras, números, "_", "-" e pontos no meio (nada de "..", "~", ":", "\\",
# espaço ou ponto no fim).
PARTE_CAMINHO_SEGURA = re.compile(r'^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$')


def caminho_estatico_permitido(caminho):
    """O arquivo do app pode ser servido? (caminho já decodificado, começando por /)"""
    partes = [p for p in caminho.split('/') if p]
    if not partes or any(not PARTE_CAMINHO_SEGURA.match(p) for p in partes):
        return False
    if len(partes) > 1 and partes[0] not in PASTAS_ESTATICAS:
        return False
    if partes[-1].lower() in ARQUIVOS_DESENVOLVIMENTO:
        return False
    return os.path.splitext(partes[-1])[1].lower() in EXTENSOES_ESTATICAS

os.makedirs(PASTA_PROJETOS, exist_ok=True)

# ---------------------------------------------------------------------------
# ACESSO PELA REDE (celular/tablet): desligado por padrão.
# Com --rede, outros aparelhos da rede local só usam a API (listar, abrir,
# salvar e excluir projetos, pesquisar preços) com o PIN mostrado ao iniciar.
# Os arquivos do app (HTML/JS/CSS) não são secretos e abrem sem PIN.
# Tentativas erradas seguidas bloqueiam o aparelho por alguns minutos.
# ---------------------------------------------------------------------------
CABECALHO_PIN = 'X-ProEletrica-Pin'
MAX_TENTATIVAS_PIN = 8
BLOQUEIO_PIN_SEGUNDOS = 300
# Somando todos os aparelhos: quem troca de IP na rede não ganha tentativas novas.
# Passou disto dentro de BLOQUEIO_PIN_SEGUNDOS, a rede toda espera (este computador continua usando).
MAX_FALHAS_PIN_GLOBAIS = 40

# Cabeçalho que o app manda em toda chamada à API. Um formulário ou imagem de outro site não
# consegue mandar cabeçalho próprio, e um fetch de outro site com ele precisa da pré-verificação
# CORS (OPTIONS), que este servidor recusa: barra CSRF mesmo com Origin "null" (iframe sandbox).
CABECALHO_APP = 'X-ProEletrica-App'


class ControleAcesso:
    """Regras de acesso à API: este computador sempre; outros aparelhos só no modo rede e com o PIN."""

    def __init__(self, modo_rede=False, pin=None, max_tentativas=MAX_TENTATIVAS_PIN, bloqueio_segundos=BLOQUEIO_PIN_SEGUNDOS, relogio=time.monotonic,
                 max_falhas_globais=MAX_FALHAS_PIN_GLOBAIS):
        self.modo_rede = bool(modo_rede)
        self.pin = str(pin) if pin else None
        self.max_tentativas = max_tentativas
        self.bloqueio_segundos = bloqueio_segundos
        self.max_falhas_globais = max_falhas_globais
        self.relogio = relogio
        self._falhas = {}          # ip → (tentativas erradas, bloqueado até)
        self._falhas_globais = []  # momentos das tentativas erradas de todos os aparelhos
        self._trava = threading.Lock()

    @staticmethod
    def e_local(ip):
        try:
            return ipaddress.ip_address(str(ip)).is_loopback
        except ValueError:
            return False

    def autorizar(self, ip, pin_enviado):
        """(permitido, status HTTP, motivo) para uma chamada à API."""
        if self.e_local(ip):
            return True, 200, 'local'
        if not self.modo_rede or not self.pin:
            return False, 403, 'Acesso pela rede desativado: inicie o servidor com --rede para usar no celular ou tablet.'
        agora = self.relogio()
        with self._trava:
            tentativas, ate = self._falhas.get(ip, (0, 0))
            if ate and agora < ate:
                return False, 429, f'Muitas tentativas com PIN errado: aguarde {int(ate - agora) + 1} s.'
            self._falhas_globais = [t for t in self._falhas_globais if agora - t < self.bloqueio_segundos]
            if len(self._falhas_globais) >= self.max_falhas_globais:
                espera = int(self._falhas_globais[0] + self.bloqueio_segundos - agora) + 1
                return False, 429, f'Muitas tentativas com PIN errado na rede: aguarde {espera} s.'
            enviado = str(pin_enviado).strip().encode('utf-8') if pin_enviado else b''
            if enviado and hmac.compare_digest(enviado, self.pin.encode('utf-8')):
                self._falhas.pop(ip, None)
                return True, 200, 'pin'
            if not pin_enviado:
                return False, 401, 'PIN necessário para acessar os projetos pela rede.'
            self._falhas_globais.append(agora)
            tentativas += 1
            ate = agora + self.bloqueio_segundos if tentativas >= self.max_tentativas else 0
            self._falhas[ip] = (0 if ate else tentativas, ate)
            return False, 401, 'PIN incorreto.'


def definir_modo_acesso(rede=False, somente_local=False, pin_informado=None):
    """(somente_local, pin, aviso): rede só quando pedida; PIN de 6 a 12 dígitos ou aleatório."""
    if not rede or somente_local:
        return True, None, None
    if pin_informado and pin_informado.isdigit() and 6 <= len(pin_informado) <= 12:
        return False, pin_informado, None
    aviso = '--pin precisa ter de 6 a 12 dígitos; usando um PIN aleatório.' if pin_informado else None
    return False, gerar_pin(), aviso


def gerar_pin():
    """PIN numérico de 6 dígitos (aleatório a cada início do servidor)."""
    return f'{secrets.randbelow(1_000_000):06d}'


CONTROLE_ACESSO = ControleAcesso()

def obter_ips_locais():
    ips = []
    try:
        nome_host = socket.gethostname()
        for ip in socket.gethostbyname_ex(nome_host)[2]:
            if not ip.startswith('127.') and not ip.startswith('169.254.'):
                ips.append(ip)
    except Exception:
        pass
    
    if not ips:
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(("8.8.8.8", 80))
            ips.append(s.getsockname()[0])
            s.close()
        except Exception:
            ips.append("127.0.0.1")
    return list(dict.fromkeys(ips))

def desenhar_banner(ip_principal, porta, somente_local=True, pin=None):
    url_local = f"http://localhost:{porta}"
    url_rede = f"http://{ip_principal}:{porta}"

    print("\n" + "=" * 70)
    print("   [+] PRO-ELÉTRICA CAD NBR 5410 - SERVIDOR WEB ATIVO COM PASTA DE PROJETOS")
    print("=" * 70)
    print(f"\n  >> PASTA DE PROJETOS SALVOS:\n     {PASTA_PROJETOS}")
    if somente_local:
        print("\n  >> SOMENTE ESTE COMPUTADOR (padrão seguro).")
        print("     Para usar no celular ou tablet na mesma rede Wi-Fi, inicie com: --rede")
    else:
        print("\n  >> NO CELULAR OU TABLET (conectado ao mesmo Wi-Fi):")
        print(f"     URL: {url_rede}")
        print(f"     PIN: {pin}   (o app pede o PIN para abrir e salvar projetos)")
        print("     Use apenas em redes confiáveis; o PIN muda a cada início do servidor.")
    print("\n  >> NESTE COMPUTADOR:")
    print(f"     URL: {url_local}")
    print("\n" + "-" * 70)
    print("  [Pressione CTRL + C para encerrar o servidor]")
    print("=" * 70 + "\n")

# ---------------------------------------------------------------------------
# PESQUISA DE PREÇOS NA INTERNET (Mercado Livre)
# O navegador não pode consultar a loja diretamente (CORS); o servidor local
# faz a busca e devolve só título, preço e link de cada anúncio.
# Se o Mercado Livre exigir credencial, defina a variável de ambiente
# MERCADOLIVRE_TOKEN com um token de acesso da sua aplicação no Mercado Livre.
# ---------------------------------------------------------------------------
URL_BUSCA_MERCADOLIVRE = 'https://api.mercadolibre.com/sites/MLB/search?q={q}&limit={n}'


def pesquisar_precos_mercadolivre(consulta, limite=20, abrir_url=None):
    consulta = ' '.join(str(consulta or '').split())[:120]
    if len(consulta) < 3:
        return {'sucesso': False, 'erro': 'Texto de busca muito curto.'}
    limite = max(1, min(int(limite or 20), 50))
    url = URL_BUSCA_MERCADOLIVRE.format(q=quote(consulta), n=limite)
    cabecalhos = {'Accept': 'application/json', 'User-Agent': 'ProEletricaCAD/1.0'}
    token = os.environ.get('MERCADOLIVRE_TOKEN', '').strip()
    if token:
        cabecalhos['Authorization'] = 'Bearer ' + token
    abrir = abrir_url or (lambda req: urllib.request.urlopen(req, timeout=12))
    try:
        with abrir(urllib.request.Request(url, headers=cabecalhos)) as resp:
            dados = json.loads(resp.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            msg = ('O Mercado Livre recusou a busca automática sem credencial. Use os links das lojas '
                   'ou defina MERCADOLIVRE_TOKEN antes de iniciar o servidor.')
        elif e.code == 429:
            msg = 'O Mercado Livre limitou as buscas por alguns instantes. Tente de novo em seguida.'
        else:
            msg = f'O Mercado Livre respondeu com erro {e.code}.'
        return {'sucesso': False, 'erro': msg, 'codigo': e.code}
    except (urllib.error.URLError, socket.timeout, TimeoutError, OSError) as e:
        return {'sucesso': False, 'erro': 'Sem conexão com a internet (ou o Mercado Livre não respondeu).'}
    except ValueError:
        return {'sucesso': False, 'erro': 'Resposta inesperada do Mercado Livre.'}

    resultados = []
    for r in (dados.get('results') or [])[:limite]:
        try:
            preco = float(r.get('price'))
        except (TypeError, ValueError):
            continue
        link = str(r.get('permalink') or '')
        resultados.append({
            'titulo': str(r.get('title') or '')[:200],
            'preco': preco,
            'moeda': str(r.get('currency_id') or 'BRL'),
            'condicao': str(r.get('condition') or ''),
            'link': link if link.startswith('https://') else ''
        })
    return {
        'sucesso': True,
        'fonte': 'Mercado Livre',
        'consulta': consulta,
        'data': datetime.datetime.now().strftime('%d/%m/%Y %H:%M'),
        'resultados': resultados
    }


def sanitizar_nome_arquivo(nome):
    if not nome:
        nome = "projeto"
    # Remove caracteres inválidos para nomes de arquivos
    caracteres_validos = "-_.() abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789áàãâéêíóôõúçÁÀÃÂÉÊÍÓÔÕÚÇ"
    nome_limpo = "".join(c for c in nome if c in caracteres_validos).strip()
    if not nome_limpo:
        nome_limpo = "projeto"
    if not nome_limpo.lower().endswith('.proeletrica'):
        nome_limpo += '.proeletrica'
    return nome_limpo

def host_permitido(host_header):
    """Aceita apenas acessos por IP, 'localhost' ou pelo nome deste computador.
    Bloqueia ataques de DNS rebinding (um site externo apontando seu domínio para este IP)."""
    if not host_header:
        return False
    host = host_header.strip()
    if host.startswith('['):  # IPv6 com porta: [::1]:8080
        host = host[1:host.find(']')] if ']' in host else host
    else:
        host = host.rsplit(':', 1)[0] if host.count(':') == 1 else host
    host = host.lower().rstrip('.')
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        pass
    nome_pc = socket.gethostname().lower()
    return host in ('localhost', nome_pc, nome_pc + '.local', nome_pc + '.lan')


def gravar_json_atomico(caminho, dados):
    """Grava em arquivo temporário e só então substitui o original,
    mantendo uma cópia .bak da versão anterior. Evita arquivo corrompido
    se o computador desligar ou a gravação falhar no meio."""
    pasta = os.path.dirname(caminho)
    fd, tmp = tempfile.mkstemp(dir=pasta, prefix='.salvando_', suffix='.tmp')
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(dados, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        if os.path.exists(caminho):
            shutil.copy2(caminho, caminho + '.bak')
        os.replace(tmp, caminho)
    except Exception:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise


class CustomHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # Sem CORS liberado: o próprio app sempre chama a API pela mesma origem.
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def requisicao_e_local(self):
        return ControleAcesso.e_local(self.client_address[0])

    def autorizar_api(self):
        """Rotas /api/: deste computador sempre; de outro aparelho, só no modo rede e com o PIN.
        Retorna True se pode prosseguir; caso contrário já respondeu."""
        ok, status, motivo = CONTROLE_ACESSO.autorizar(self.client_address[0], self.headers.get(CABECALHO_PIN))
        if not ok:
            self.responder_json(status, {'sucesso': False, 'erro': motivo, 'precisaPin': status == 401})
        return ok

    def validar_origem(self, api=False):
        """Recusa requisições vindas de outros sites (CSRF) e Hosts desconhecidos.
        Na API exige também o cabeçalho do app (CABECALHO_APP) e recusa Origin "null" e
        Sec-Fetch-Site cross-site. Retorna True se pode prosseguir; caso contrário já respondeu 403."""
        host = self.headers.get('Host', '')
        if not host_permitido(host):
            self.responder_json(403, {'sucesso': False, 'erro': 'Host não permitido.'})
            return False
        origem = self.headers.get('Origin')
        if origem == 'null' and api:
            self.responder_json(403, {'sucesso': False, 'erro': 'Origem não permitida.'})
            return False
        if origem and origem != 'null':
            if urlparse(origem).netloc.lower() != host.lower():
                self.responder_json(403, {'sucesso': False, 'erro': 'Origem não permitida.'})
                return False
        if api:
            if self.headers.get('Sec-Fetch-Site', '').lower() == 'cross-site' or self.headers.get(CABECALHO_APP) != '1':
                self.responder_json(403, {'sucesso': False, 'erro': 'Pedido de fora do app recusado.'})
                return False
        return True

    def do_OPTIONS(self):
        # Nenhuma rota precisa de preflight CORS, pois o app é servido pela mesma origem.
        self.send_response(403)
        self.end_headers()

    def responder_json(self, status, dados):
        corpo = json.dumps(dados, ensure_ascii=False, indent=2).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        parsed = urlparse(self.path)
        caminho = unquote(parsed.path)
        api = caminho.startswith('/api/')
        if not self.validar_origem(api):
            return
        if api and not self.autorizar_api():
            return

        # Rota de status do servidor e pasta
        # Pesquisa de preço de um material na internet (Mercado Livre)
        if caminho == '/api/pesquisar-preco':
            params = parse_qs(parsed.query)
            consulta = (params.get('q') or [''])[0]
            try:
                limite = int((params.get('limite') or ['20'])[0])
            except ValueError:
                limite = 20
            self.responder_json(200, pesquisar_precos_mercadolivre(consulta, limite))
            return

        if caminho == '/api/status':
            self.responder_json(200, {
                'status': 'online',
                'pasta_projetos': PASTA_PROJETOS,
                'total_projetos': len([f for f in os.listdir(PASTA_PROJETOS) if f.lower().endswith('.proeletrica')])
            })
            return

        # Rota para listar arquivos salvos na pasta 'projetos'
        if caminho == '/api/projetos':
            try:
                arquivos = []
                for f in os.listdir(PASTA_PROJETOS):
                    if f.lower().endswith('.proeletrica'):
                        caminho_completo = os.path.join(PASTA_PROJETOS, f)
                        stats = os.stat(caminho_completo)
                        mod_dt = datetime.datetime.fromtimestamp(stats.st_mtime)
                        
                        nome_projeto = f[:-12]
                        resumo = {}
                        try:
                            with open(caminho_completo, 'r', encoding='utf-8') as arq_json:
                                dados = json.load(arq_json)
                                if 'projeto' in dados and isinstance(dados['projeto'], dict):
                                    nome_projeto = dados['projeto'].get('nome', nome_projeto)
                                if 'estado' in dados and isinstance(dados['estado'], dict):
                                    est = dados['estado']
                                    resumo = {
                                        'pavimentos': len(est.get('pavimentos', [])),
                                        'comodos': len(est.get('comodos', [])),
                                        'pontos': len(est.get('pontosEletricos', []))
                                    }
                        except Exception:
                            pass

                        arquivos.append({
                            'arquivo': f,
                            'nome': nome_projeto,
                            'tamanho_bytes': stats.st_size,
                            'modificado_em': mod_dt.strftime('%d/%m/%Y %H:%M:%S'),
                            'timestamp': stats.st_mtime,
                            'resumo': resumo
                        })
                
                # Ordena pelos mais recentes primeiro
                arquivos.sort(key=lambda x: x['timestamp'], reverse=True)
                self.responder_json(200, {'sucesso': True, 'projetos': arquivos, 'pasta': PASTA_PROJETOS})
            except Exception as e:
                self.responder_json(500, {'sucesso': False, 'erro': str(e)})
            return

        # Rota para carregar um projeto específico da pasta 'projetos'
        if caminho == '/api/projetos/carregar':
            params = parse_qs(parsed.query)
            nome_arq = params.get('arquivo', [''])[0]
            nome_arq = os.path.basename(nome_arq) # Evita path traversal

            caminho_completo = os.path.join(PASTA_PROJETOS, nome_arq)
            if not nome_arq.lower().endswith('.proeletrica') or not os.path.isfile(caminho_completo):
                self.responder_json(404, {'sucesso': False, 'erro': 'Arquivo de projeto não encontrado.'})
                return

            try:
                with open(caminho_completo, 'r', encoding='utf-8') as f:
                    dados = json.load(f)
                self.responder_json(200, {'sucesso': True, 'arquivo': nome_arq, 'dados': dados})
            except Exception as e:
                self.responder_json(500, {'sucesso': False, 'erro': f'Erro ao ler arquivo: {str(e)}'})
            return

        # Rota padrão para página inicial
        if caminho in ('/', ''):
            self.path = '/index.html'
            caminho = '/index.html'

        # Arquivos estáticos: só os da raiz e das pastas do app (css, js, libs), com nomes simples e
        # extensões da lista. Ficam de fora .git, projetos (só pela API), scripts, testes,
        # servidor_ativacao, normas, node_modules, dist e os arquivos de desenvolvimento.
        if not caminho_estatico_permitido(caminho):
            self.send_error(404, 'Arquivo não encontrado')
            return

        super().do_GET()

    def do_HEAD(self):
        self.send_error(405)

    def do_POST(self):
        parsed = urlparse(self.path)
        caminho = unquote(parsed.path)
        # Só a API aceita POST: recusa antes de ler o corpo (até 50 MB) de quem nem passou pelo PIN
        if not caminho.startswith('/api/'):
            self.responder_json(404, {'sucesso': False, 'erro': 'Rota não encontrada'})
            return
        if not self.validar_origem(True) or not self.autorizar_api():
            return

        try:
            length = int(self.headers.get('Content-Length', 0))
        except ValueError:
            self.responder_json(400, {'sucesso': False, 'erro': 'Content-Length inválido.'})
            return
        if length > TAMANHO_MAX_CORPO:
            self.responder_json(413, {'sucesso': False, 'erro': 'Projeto excede o tamanho máximo de 50 MB.'})
            return
        try:
            corpo_raw = self.rfile.read(length).decode('utf-8') if length > 0 else '{}'
        except UnicodeDecodeError:
            self.responder_json(400, {'sucesso': False, 'erro': 'Corpo da requisição não está em UTF-8.'})
            return

        # Salvar projeto diretamente na pasta 'projetos/'
        if caminho == '/api/projetos/salvar':
            try:
                payload = json.loads(corpo_raw)
                if not isinstance(payload, dict):
                    self.responder_json(400, {'sucesso': False, 'erro': 'Formato de projeto inválido.'})
                    return
                projeto_info = payload.get('projeto') if isinstance(payload.get('projeto'), dict) else {}
                nome_base = payload.get('nomeArquivo') or projeto_info.get('nome') or 'Projeto_Eletrico'
                if not isinstance(nome_base, str):
                    nome_base = 'Projeto_Eletrico'
                nome_arq = sanitizar_nome_arquivo(nome_base)
                
                caminho_arquivo = os.path.join(PASTA_PROJETOS, nome_arq)

                # Salva com formatação bonita e UTF-8 (gravação atômica + backup .bak)
                gravar_json_atomico(caminho_arquivo, payload)

                print(f"[+] Projeto salvo com sucesso: {caminho_arquivo}")
                self.responder_json(200, {
                    'sucesso': True,
                    'mensagem': f'Projeto gravado na pasta com sucesso!',
                    'arquivo': nome_arq,
                    'caminho': caminho_arquivo
                })
            except json.JSONDecodeError:
                self.responder_json(400, {'sucesso': False, 'erro': 'JSON do projeto inválido.'})
            except Exception as e:
                print(f"[-] Erro ao salvar projeto: {e}")
                self.responder_json(500, {'sucesso': False, 'erro': str(e)})
            return

        # Excluir projeto da pasta (move para projetos/lixeira, permitindo recuperar)
        if caminho == '/api/projetos/excluir':
            try:
                payload = json.loads(corpo_raw)
                nome_arq = os.path.basename(str(payload.get('arquivo', '')))
                caminho_completo = os.path.join(PASTA_PROJETOS, nome_arq)
                if nome_arq.lower().endswith('.proeletrica') and os.path.isfile(caminho_completo):
                    os.makedirs(PASTA_LIXEIRA, exist_ok=True)
                    carimbo = datetime.datetime.now().strftime('%Y%m%d_%H%M%S')
                    destino = os.path.join(PASTA_LIXEIRA, f'{carimbo}_{nome_arq}')
                    os.replace(caminho_completo, destino)
                    if os.path.isfile(caminho_completo + '.bak'):
                        os.replace(caminho_completo + '.bak', destino + '.bak')
                    self.responder_json(200, {'sucesso': True, 'mensagem': f'Arquivo "{nome_arq}" movido para a lixeira (projetos/lixeira).'})
                else:
                    self.responder_json(404, {'sucesso': False, 'erro': 'Arquivo não encontrado.'})
            except Exception as e:
                self.responder_json(500, {'sucesso': False, 'erro': str(e)})
            return

        # Abrir a pasta 'projetos' no Explorador de Arquivos do Windows
        if caminho == '/api/projetos/abrir_pasta':
            # Só faz sentido (e só é seguro) a partir deste próprio computador
            if not self.requisicao_e_local():
                self.responder_json(403, {'sucesso': False, 'erro': 'Abrir a pasta só é permitido neste computador.'})
                return
            try:
                if sys.platform.startswith('win'):
                    os.startfile(PASTA_PROJETOS)
                elif sys.platform.startswith('darwin'):
                    subprocess.Popen(['open', PASTA_PROJETOS])
                else:
                    subprocess.Popen(['xdg-open', PASTA_PROJETOS])
                self.responder_json(200, {'sucesso': True, 'pasta': PASTA_PROJETOS})
            except Exception as e:
                self.responder_json(500, {'sucesso': False, 'erro': str(e)})
            return

        self.responder_json(404, {'sucesso': False, 'erro': 'Rota não encontrada'})

def main():
    parser = argparse.ArgumentParser(description='Servidor local do PRO-ELÉTRICA CAD NBR 5410')
    parser.add_argument('--porta', type=int, default=PORTA_PADRAO, help='Porta inicial (padrão: 8080)')
    parser.add_argument('--rede', action='store_true',
                        help='Permite o acesso pelo celular/tablet na rede local, protegido por PIN')
    parser.add_argument('--pin', type=str, default=None,
                        help='PIN fixo para o modo --rede (6 a 12 dígitos); sem ele, um PIN aleatório é gerado')
    parser.add_argument('--somente-local', action='store_true',
                        help='(padrão) Aceita conexões apenas deste computador')
    args = parser.parse_args()

    diretorio = os.path.dirname(os.path.abspath(__file__))
    os.chdir(diretorio)

    somente_local, pin, aviso_pin = definir_modo_acesso(args.rede, args.somente_local, args.pin)
    if aviso_pin:
        print('Aviso: ' + aviso_pin)
    CONTROLE_ACESSO.modo_rede = not somente_local
    CONTROLE_ACESSO.pin = pin

    endereco = '127.0.0.1' if somente_local else '0.0.0.0'
    ip_principal = '127.0.0.1'
    if not somente_local:
        ips = obter_ips_locais()
        ip_principal = ips[0] if ips else "127.0.0.1"

    porta = args.porta
    servidor = None

    http.server.ThreadingHTTPServer.allow_reuse_address = True
    http.server.ThreadingHTTPServer.daemon_threads = True
    for p in range(porta, porta + 10):
        try:
            servidor = http.server.ThreadingHTTPServer((endereco, p), CustomHandler)
            porta = p
            break
        except OSError:
            continue

    if not servidor:
        print(f"Erro: Nao foi possivel vincular o servidor as portas {porta}-{porta+9}")
        sys.exit(1)

    desenhar_banner(ip_principal, porta, somente_local, pin)

    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor finalizado com sucesso.")
        servidor.server_close()

if __name__ == '__main__':
    main()
