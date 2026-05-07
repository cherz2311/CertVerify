import { create } from 'zustand'
import { ethers } from 'ethers'

// Public Sepolia RPC endpoints — used as fallbacks when the user's MetaMask
// default RPC is rate-limited (error -32002). Order matters: most reliable first.
const SEPOLIA_RPC_URLS = [
  'https://ethereum-sepolia-rpc.publicnode.com',
  'https://rpc.sepolia.org',
  'https://sepolia.gateway.tenderly.co',
  'https://1rpc.io/sepolia',
]

// Friendly message for known MetaMask/JSON-RPC error codes.
const friendlyRpcError = (error) => {
  if (!error) return 'Unknown wallet error'
  // -32002: request already pending OR upstream RPC rate-limited (recent MetaMask reuses this code).
  if (error.code === -32002) {
    if (typeof error.message === 'string' && error.message.includes('too many errors')) {
      return 'Sepolia RPC is rate-limited right now. Try again in ~30 seconds, or switch to a different RPC in MetaMask network settings.'
    }
    return 'A MetaMask request is already pending — please open MetaMask and respond to it.'
  }
  if (error.code === 4001) return 'Connection request rejected in MetaMask.'
  if (error.code === -32603) return 'MetaMask internal error. Try reloading the page.'
  return error.message || String(error)
}

// Retry an async RPC call with exponential backoff. Only retries transient
// rate-limit / network errors (-32002, -32603, network errors). Rejections
// like 4001 (user denied) bubble up immediately.
const withRpcRetry = async (fn, { retries = 3, baseDelayMs = 400 } = {}) => {
  let lastError
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      const isTransient =
        error?.code === -32002 ||
        error?.code === -32603 ||
        error?.code === -32005 || // request limit exceeded
        (typeof error?.message === 'string' && /too many|rate|timeout|network/i.test(error.message))
      if (!isTransient || attempt === retries) throw error
      const delay = baseDelayMs * Math.pow(2, attempt)
      await new Promise((r) => setTimeout(r, delay))
    }
  }
  throw lastError
}

// Fetch balance via injected provider with retry; on persistent failure, fall
// back to a public Sepolia RPC. Returns balance in ETH (number) or null.
const fetchBalanceWithFallback = async (address, chainIdHex) => {
  try {
    const wei = await withRpcRetry(() =>
      window.ethereum.request({ method: 'eth_getBalance', params: [address, 'latest'] })
    )
    return parseInt(wei, 16) / 1e18
  } catch (primaryError) {
    // Only attempt public-RPC fallback on Sepolia.
    if (chainIdHex !== '0xaa36a7') {
      console.warn('Balance fetch failed, no fallback for chain', chainIdHex, primaryError)
      return null
    }
    for (const url of SEPOLIA_RPC_URLS) {
      try {
        const provider = new ethers.JsonRpcProvider(url)
        const wei = await provider.getBalance(address)
        return Number(ethers.formatEther(wei))
      } catch (fallbackError) {
        console.warn(`Fallback RPC ${url} failed:`, fallbackError?.message || fallbackError)
      }
    }
    console.warn('All Sepolia fallback RPCs failed; returning null balance')
    return null
  }
}

// Module-level flag so MetaMask event listeners are only registered once,
// even if connectWallet runs again (e.g. after accountsChanged).
let metamaskListenersAttached = false

const useWallet = create((set, get) => ({
  // Wallet state
  isConnected: false,
  address: null,
  chainId: null,
  balance: null,
  isConnecting: false,
  error: null,

  // Contract info
  contractAddress: '0x7988Ac7787ceBf2946c90E5bB93873fdAc3d818A', // Sepolia contract
  contractABI: null,

  // Actions
  connectWallet: async () => {
    set({ isConnecting: true, error: null })
    
    try {
      // Check if MetaMask is installed
      if (!window.ethereum) {
        throw new Error('MetaMask is not installed. Please install MetaMask to continue.')
      }

      // Request account access (with retry for transient RPC errors)
      const accounts = await withRpcRetry(() =>
        window.ethereum.request({ method: 'eth_requestAccounts' })
      )

      if (accounts.length === 0) {
        throw new Error('No accounts found')
      }

      const address = accounts[0]

      // Get chain ID (with retry)
      const chainIdHex = await withRpcRetry(() =>
        window.ethereum.request({ method: 'eth_chainId' })
      )

      // Balance fetch is best-effort: if the user's RPC is rate-limited we
      // still want the wallet to connect so they can retry/switch networks.
      const balance = await fetchBalanceWithFallback(address, chainIdHex)

      set({
        isConnected: true,
        address,
        chainId: parseInt(chainIdHex, 16),
        balance,
        isConnecting: false,
        error: null
      })

      // Set up event listeners
      get().setupEventListeners()

      // Auto-link wallet if not already linked
      try {
        await get().getWalletStatus()
      } catch (error) {
        console.log('Wallet not linked, will need to link manually')
      }

      return { address, chainId: parseInt(chainIdHex, 16) }
    } catch (error) {
      const friendly = friendlyRpcError(error)
      console.error('Error connecting wallet:', friendly, error)
      set({
        isConnected: false,
        address: null,
        chainId: null,
        balance: null,
        isConnecting: false,
        error: friendly
      })
      const wrapped = new Error(friendly)
      wrapped.code = error?.code
      wrapped.cause = error
      throw wrapped
    }
  },

  disconnectWallet: () => {
    set({
      isConnected: false,
      address: null,
      chainId: null,
      balance: null,
      error: null
    })
  },

  switchToSepolia: async () => {
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0xaa36a7' }], // Sepolia 11155111
      })
    } catch (switchError) {
      // This error code indicates that the chain has not been added to MetaMask
      if (switchError.code === 4902) {
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: '0xaa36a7', // 11155111 in hex
                chainName: 'Sepolia',
                rpcUrls: SEPOLIA_RPC_URLS,
                nativeCurrency: {
                  name: 'SepoliaETH',
                  symbol: 'SepoliaETH',
                  decimals: 18,
                },
                blockExplorerUrls: ['https://sepolia.etherscan.io'],
              },
            ],
          })
        } catch (addError) {
          throw new Error('Failed to add Sepolia network to MetaMask')
        }
      } else {
        throw switchError
      }
    }
  },

  switchToLocalhost: async () => {
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x7a69' }], // Localhost 31337
      })
    } catch (switchError) {
      // This error code indicates that the chain has not been added to MetaMask
      if (switchError.code === 4902) {
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [
              {
                chainId: '0x7a69', // 31337 in hex
                chainName: 'Localhost 8545',
                rpcUrls: ['http://localhost:8545'],
                nativeCurrency: {
                  name: 'ETH',
                  symbol: 'ETH',
                  decimals: 18,
                },
                blockExplorerUrls: [],
              },
            ],
          })
        } catch (addError) {
          throw new Error('Failed to add Localhost network to MetaMask')
        }
      } else {
        throw switchError
      }
    }
  },

  setupEventListeners: () => {
    if (!window.ethereum || metamaskListenersAttached) return
    metamaskListenersAttached = true

    // Account switched in MetaMask — refresh address + balance without
    // re-running the full connectWallet flow (which would re-register listeners).
    window.ethereum.on('accountsChanged', async (accounts) => {
      if (accounts.length === 0) {
        get().disconnectWallet()
        return
      }
      const address = accounts[0]
      const chainIdHex = await window.ethereum
        .request({ method: 'eth_chainId' })
        .catch(() => null)
      const balance = chainIdHex
        ? await fetchBalanceWithFallback(address, chainIdHex)
        : null
      set({
        isConnected: true,
        address,
        chainId: chainIdHex ? parseInt(chainIdHex, 16) : get().chainId,
        balance,
        error: null,
      })
    })

    // Chain switched — update chainId AND refetch balance for the new chain.
    window.ethereum.on('chainChanged', async (chainIdHex) => {
      const address = get().address
      const balance = address
        ? await fetchBalanceWithFallback(address, chainIdHex)
        : null
      set({ chainId: parseInt(chainIdHex, 16), balance })
    })
  },

  // Contract interaction methods
  issueCertificate: async (holderName, courseName, validUntil, ipfsHash) => {
    if (!get().isConnected) {
      throw new Error('Wallet not connected')
    }

    try {
      // Ensure we're on Sepolia
      await get().switchToSepolia()

      // Load contract ABI (you'll need to add this)
      const contractABI = get().contractABI
      if (!contractABI) {
        throw new Error('Contract ABI not loaded')
      }

      // Create contract instance
      const provider = new ethers.BrowserProvider(window.ethereum)
      const signer = await provider.getSigner()
      const contract = new ethers.Contract(get().contractAddress, contractABI, signer)

      // Call the issueCertificate function
      const tx = await contract.issueCertificate(holderName, courseName, validUntil, ipfsHash)
      
      // Wait for transaction to be mined
      const receipt = await tx.wait()
      
      return {
        hash: receipt.hash,
        blockNumber: receipt.blockNumber,
        gasUsed: receipt.gasUsed.toString()
      }
    } catch (error) {
      console.error('Error issuing certificate on blockchain:', error)
      throw error
    }
  },

  // Load contract ABI
  loadContractABI: async () => {
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:4000'}/api/cert/contract/abi`)
      const abi = await response.json()
      set({ contractABI: abi })
      return abi
    } catch (error) {
      console.error('Error loading contract ABI:', error)
      throw error
    }
  },

  // Link wallet to user account
  linkWallet: async (walletAddress) => {
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:4000'}/api/cert/link-wallet`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('certchain_token')}`
        },
        body: JSON.stringify({ walletAddress })
      })
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.message)
      }
      
      const result = await response.json()
      return result
    } catch (error) {
      console.error('Error linking wallet:', error)
      throw error
    }
  },

  // Unlink wallet from user account
  unlinkWallet: async () => {
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:4000'}/api/cert/unlink-wallet`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('certchain_token')}`
        }
      })
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.message)
      }
      
      const result = await response.json()
      return result
    } catch (error) {
      console.error('Error unlinking wallet:', error)
      throw error
    }
  },

  // Get wallet status from server
  getWalletStatus: async () => {
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:4000'}/api/cert/wallet-status`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('certchain_token')}`
        }
      })
      
      if (!response.ok) {
        throw new Error('Failed to get wallet status')
      }
      
      const result = await response.json()
      return result
    } catch (error) {
      console.error('Error getting wallet status:', error)
      throw error
    }
  }
}))

export default useWallet

