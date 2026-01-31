# TO use FASTAPI
from fastapi import FastAPI
import os
from dotenv_vault import load_dotenv

load_dotenv()

app = FastAPI()