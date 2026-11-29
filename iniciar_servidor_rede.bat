@echo off
rem Inicia o servidor local liberando o acesso pela rede Wi-Fi (celular/tablet), protegido por PIN.
call "%~dp0iniciar_servidor.bat" --rede %*
