import json, sys
casos = json.load(open(sys.argv[1]))
# GF(256) independente
exp = [0]*512; log = [0]*256; x = 1
for i in range(255):
    exp[i] = x; log[x] = i; x <<= 1
    if x & 0x100: x ^= 0x11d
for i in range(255, 512): exp[i] = exp[i-255]
def gmul(a, b): return 0 if a == 0 or b == 0 else exp[log[a]+log[b]]
# tabela da norma (M)
FORMATO_M = ['101010000010010','101000100100101','101111001111100','101101101001011',
             '100010111111001','100000011001110','100111110010111','100101010100000']
VERSAO = {7:0x07C94, 8:0x085BC, 9:0x09A99, 10:0x0A4D3}
ALINH = {1:[],2:[6,18],3:[6,22],4:[6,26],5:[6,30],6:[6,34],7:[6,22,38],8:[6,24,42],9:[6,26,46],10:[6,28,50]}
# (ecc por bloco, [(n blocos, dados por bloco), ...])
BLOCOS = {1:(10,[(1,16)]),2:(16,[(1,28)]),3:(26,[(1,44)]),4:(18,[(2,32)]),5:(24,[(2,43)]),
          6:(16,[(4,27)]),7:(18,[(4,31)]),8:(22,[(2,38),(2,39)]),9:(22,[(3,36),(2,37)]),10:(26,[(4,43),(1,44)])}
MASK = [lambda i,j:(i+j)%2==0, lambda i,j:i%2==0, lambda i,j:j%3==0, lambda i,j:(i+j)%3==0,
        lambda i,j:(i//2+j//3)%2==0, lambda i,j:(i*j)%2+(i*j)%3==0, lambda i,j:((i*j)%2+(i*j)%3)%2==0,
        lambda i,j:((i+j)%2+(i*j)%3)%2==0]
falhas = 0
for c in casos:
    M = [[int(ch) for ch in linha] for linha in c['m']]
    n = len(M); v = (n-17)//4
    erro = []
    if v != c['v']: erro.append('tamanho')
    # finders
    def finder(r0, c0):
        for i in range(7):
            for j in range(7):
                esc = i in (0,6) or j in (0,6) or (2<=i<=4 and 2<=j<=4)
                if M[r0+i][c0+j] != esc: return False
        return True
    if not (finder(0,0) and finder(0,n-7) and finder(n-7,0)): erro.append('finder')
    # separadores
    for k in range(8):
        if M[7][k] or M[k][7] or M[7][n-1-k] or M[k][n-8] or M[n-8][k] or M[n-1-k][7]: erro.append('separador'); break
    # timing
    for k in range(8, n-8):
        if M[6][k] != (k%2==0) or M[k][6] != (k%2==0): erro.append('timing'); break
    # alinhamento
    pos = ALINH[v]
    for a in pos:
        for b in pos:
            if (a,b) in [(6,6),(6,pos[-1]),(pos[-1],6)]: continue
            for di in range(-2,3):
                for dj in range(-2,3):
                    if M[a+di][b+dj] != (max(abs(di),abs(dj)) != 1): erro.append('alinh'); break
    if M[n-8][8] != 1: erro.append('modulo escuro')
    # formato (cópia 1): bits 14..0, posições da norma
    f1 = [M[8][j] for j in (0,1,2,3,4,5,7,8)] + [M[i][8] for i in (7,5,4,3,2,1,0)]
    f2 = [M[i][8] for i in range(n-1, n-8, -1)] + [M[8][j] for j in range(n-8, n)]
    s1 = ''.join(map(str,f1)); s2 = ''.join(map(str,f2))
    if s1 != s2: erro.append('formato diferente nas cópias')
    if s1 not in FORMATO_M: erro.append('formato inválido ' + s1)
    mask = FORMATO_M.index(s1) if s1 in FORMATO_M else 0
    if mask != c['mask']: erro.append('máscara')
    if v >= 7:
        bits = 0
        # bloco inferior esquerdo: linhas n-11..n-9, colunas 0..5 (bit i em (n-11+i%3, i//3))
        for i in range(18):
            if M[n-11+i%3][i//3]: bits |= 1 << i
        bits2 = 0
        for i in range(18):
            if M[i//3][n-11+i%3]: bits2 |= 1 << i
        if bits != VERSAO[v] or bits2 != VERSAO[v]: erro.append('versão %x %x' % (bits, bits2))
    # região funcional
    F = [[False]*n for _ in range(n)]
    def marca(r0,c0,h,w):
        for i in range(r0,r0+h):
            for j in range(c0,c0+w):
                if 0<=i<n and 0<=j<n: F[i][j]=True
    marca(0,0,9,9); marca(0,n-8,9,8); marca(n-8,0,8,9)
    marca(6,0,1,n); marca(0,6,n,1)
    for a in pos:
        for b in pos:
            if (a,b) in [(6,6),(6,pos[-1]),(pos[-1],6)]: continue
            marca(a-2,b-2,5,5)
    if v >= 7: marca(0,n-11,6,3); marca(n-11,0,3,6)
    # leitura zigue-zague
    bits = []
    j = n-1; sobe = True
    while j > 0:
        if j == 6: j = 5
        linhas = range(n-1,-1,-1) if sobe else range(n)
        for i in linhas:
            for jj in (j, j-1):
                if not F[i][jj]:
                    bits.append(M[i][jj] ^ (1 if MASK[mask](i,jj) else 0))
        sobe = not sobe; j -= 2
    cw = [int(''.join(map(str,bits[k:k+8])),2) for k in range(0, len(bits)//8*8, 8)]
    ecc, grupos = BLOCOS[v]
    tams = [d for (q,d) in grupos for _ in range(q)]
    nb = len(tams)
    dados = [[] for _ in range(nb)]; k = 0
    for i in range(max(tams)):
        for b in range(nb):
            if i < tams[b]: dados[b].append(cw[k]); k += 1
    eccs = [[] for _ in range(nb)]
    for i in range(ecc):
        for b in range(nb): eccs[b].append(cw[k]); k += 1
    for b in range(nb):
        r = dados[b] + eccs[b]
        for s in range(ecc):
            a = exp[s]; acc = 0
            for coef in r: acc = gmul(acc, a) ^ coef
            if acc: erro.append('RS bloco %d' % b); break
    fluxo = ''.join(format(x,'08b') for bl in dados for x in bl)
    if fluxo[:4] != '0100': erro.append('modo')
    nbits = 8 if v < 10 else 16
    cnt = int(fluxo[4:4+nbits],2)
    payload = bytes(int(fluxo[4+nbits+8*i:12+nbits+8*i],2) for i in range(cnt))
    if payload.decode('utf-8') != c['t']: erro.append('conteúdo')
    if erro:
        falhas += 1; print('FALHA', c['t'][:30], 'v', v, 'mask', c['mask'], erro[:4])
print('casos', len(casos), 'falhas', falhas)
